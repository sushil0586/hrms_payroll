const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test');const ts=require('typescript');const source=fs.readFileSync(path.resolve(__dirname,'../../src/lib/ui/attendance-date-time.ts'),'utf8');const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;const tzExports={};vm.runInNewContext(js,{exports:tzExports,Intl,Date,Set,Number,Error});const {attendanceInputToUtc:utc,formatAttendanceDateTime:fmt}=tzExports;
function check(name,fn){test(name,fn);}
check('IST entered08:39 becomes03:09UTC',()=>assert.equal(utc('2026-11-09T08:39','Asia/Kolkata'),'2026-11-09T03:09:00.000Z'));
check('IST entered19:39 becomes14:09UTC',()=>assert.equal(utc('2026-11-09T19:39','Asia/Kolkata'),'2026-11-09T14:09:00.000Z'));
check('same stored instant displays with explicit offset',()=>assert.equal(fmt('2026-11-09T03:09:00Z','Asia/Kolkata'),'09 Nov 2026, 08:39 UTC+05:30'));
check('historical08:39UTC displays14:09IST without rewriting',()=>assert.equal(fmt('2026-11-09T08:39:00Z','Asia/Kolkata'),'09 Nov 2026, 14:09 UTC+05:30'));
check('overnight22to06 retains next date and8hour span',()=>assert.equal((Date.parse(utc('2026-11-10T06:00','Asia/Kolkata'))-Date.parse(utc('2026-11-09T22:00','Asia/Kolkata')))/3600000,8));
check('UTC midnight converts to prior UTC date in positive zone',()=>assert.equal(utc('2026-11-09T00:15','Asia/Kolkata'),'2026-11-08T18:45:00.000Z'));
check('negative-offset summer daylight saving',()=>assert.equal(utc('2026-07-01T09:00','America/New_York'),'2026-07-01T13:00:00.000Z'));
check('negative-offset winter',()=>assert.equal(utc('2026-11-09T09:00','America/New_York'),'2026-11-09T14:00:00.000Z'));
check('nonexistent DST wall time rejected',()=>assert.throws(()=>utc('2026-03-08T02:30','America/New_York'),/does not exist/));
check('ambiguous DST wall time rejected',()=>assert.throws(()=>utc('2026-11-01T01:30','America/New_York'),/occurs twice/));
check('half-hour daylight saving zone',()=>assert.equal(utc('2026-12-01T09:00','Australia/Lord_Howe'),'2026-11-30T22:00:00.000Z'));
check('fractional nonDST offset',()=>assert.equal(utc('2026-11-09T08:39','Asia/Kathmandu'),'2026-11-09T02:54:00.000Z'));
check('UTC input staysUTC',()=>assert.equal(utc('2026-11-09T08:39','UTC'),'2026-11-09T08:39:00.000Z'));
check('invalid dates and fields rejected',()=>{for(const v of ['2026-02-30T09:00','2026-00-01T09:00','2026-11-09T24:00','2026-11-09T09:60','2026-11-09',''])assert.throws(()=>utc(v,'Asia/Kolkata'));});
check('blank/invalid stored time safely displayed',()=>{assert.equal(fmt(null,'Asia/Kolkata'),'Not recorded');assert.equal(fmt('bad','Asia/Kolkata'),'Not recorded')});
