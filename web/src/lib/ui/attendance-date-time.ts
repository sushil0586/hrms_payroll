/** Attendance wall times always belong to the configured company zone, not the browser zone. */
function wallParts(instant: Date, timeZone: string) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-GB-u-nu-latn", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(instant).map(part => [part.type, part.value]));
}

function wallEpoch(year: number, month: number, day: number, hour: number, minute: number, second: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  return date;
}

/** Format a stored instant for a company-local datetime input. */
export function attendanceInstantToInput(value: string | null | undefined, timeZone: string): string | null {
  if (!value) return null;
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) throw new Error("The stored attendance time is invalid.");
  const p = wallParts(instant, timeZone);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Reject ambiguous/nonexistent DST wall times instead of silently picking another instant. */
export function attendanceInputToUtc(value: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) throw new Error("Enter a valid date and time.");
  const [year, month, day, hour, minute, second] = match.slice(1).map(part => Number(part ?? 0));
  const wall = wallEpoch(year, month, day, hour, minute, second);
  if (year < 1 || month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59 || wall.getUTCFullYear() !== year || wall.getUTCMonth() + 1 !== month || wall.getUTCDate() !== day) {
    throw new Error("Enter a valid date and time.");
  }
  const offsets = new Set<number>();
  // Sample both sides of nearby offset transitions, including half-hour DST changes.
  for (const hours of [-48, -24, -12, 0, 12, 24, 48]) {
    const sample = new Date(wall.getTime() + hours * 3_600_000);
    const p = wallParts(sample, timeZone);
    offsets.add(wallEpoch(Number(p.year), Number(p.month), Number(p.day), Number(p.hour), Number(p.minute), Number(p.second)).getTime() - sample.getTime());
  }
  const candidates = [...offsets].map(offset => new Date(wall.getTime() - offset)).filter(instant => {
    const p = wallParts(instant, timeZone);
    return Number(p.year) === year && Number(p.month) === month && Number(p.day) === day && Number(p.hour) === hour && Number(p.minute) === minute && Number(p.second) === second;
  });
  if (!candidates.length) throw new Error(`This time does not exist in ${timeZone} because the clocks change. Enter a valid time.`);
  if (candidates.length !== 1) throw new Error(`This time occurs twice in ${timeZone} because the clocks change. Contact HR to clarify the punch time.`);
  return candidates[0].toISOString();
}

export function formatAttendanceDateTime(value: string | null | undefined, timeZone: string): string {
  if (!value) return "Not recorded";
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return "Not recorded";
  const p = wallParts(instant, timeZone);
  const offset = Math.round((wallEpoch(Number(p.year), Number(p.month), Number(p.day), Number(p.hour), Number(p.minute), Number(p.second)).getTime() - Math.floor(instant.getTime() / 1000) * 1000) / 60_000);
  const absolute = Math.abs(offset);
  const label = offset === 0 ? "UTC" : `UTC${offset < 0 ? "-" : "+"}${String(Math.floor(absolute / 60)).padStart(2, "0")}:${String(absolute % 60).padStart(2, "0")}`;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${p.day} ${months[Number(p.month) - 1]} ${p.year}, ${p.hour}:${p.minute} ${label}`;
}
