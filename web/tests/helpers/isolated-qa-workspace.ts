import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { APIRequestContext, TestInfo } from "@playwright/test";
import type { Persona } from "./staging-auth";

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(__dirname, "../../..");

export type IsolatedQaWorkspace = {
  seedRef: string;
  manifestPath: string;
  tempDir: string;
  manifest: {
    tenant: { id: string; code: string };
    credentials: Record<string, { username: string; employee_id: string; employee_code: string }>;
    payroll: { calendar_id: string; period_id: string; pay_group_id: string; salary_assignment_id: string };
    leave: { policy_id: string; balance_id: string };
    attendance: { policy_id: string; shift_id: string };
    fixtures: {
      attendance_regularization_id: string;
      document_category_id: string;
      leave_request_id: string;
      payroll_run_id: string;
      platform_onboarding_id: string;
      manager_notification_id: string;
      employee_notification_id: string;
    };
    platform_admin: { username: string; platform_only: boolean };
    platform_cleanup_admin: { username: string; platform_only: boolean };
    checks: Record<string, boolean>;
  };
};

async function runWorkspaceCommand(args: string[]) {
  return execFileAsync(process.env.HRMS_QA_PYTHON || path.join(repoRoot, ".venv/bin/python"), ["backend/manage.py", "manage_playwright_workspace", ...args], {
    cwd: repoRoot,
    env: process.env,
    maxBuffer: 2 * 1024 * 1024,
  });
}

export async function provisionIsolatedQaWorkspace(testInfo: TestInfo): Promise<IsolatedQaWorkspace> {
  const safeTitle = testInfo.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase().replace(/^-|-$/g, "").slice(0, 16);
  const seedRef = `${safeTitle || "fixture"}-${testInfo.workerIndex}-${Date.now().toString(36)}`.slice(0, 32).replace(/-+/g, "-").replace(/^-|-$/g, "");
  const tempDir = await mkdtemp(path.join(tmpdir(), "hrms-playwright-"));
  const manifestPath = path.join(tempDir, "workspace.json");
  await runWorkspaceCommand(["--seed-ref", seedRef, "--output-file", manifestPath]);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  return { seedRef, manifestPath, tempDir, manifest };
}

export async function loadIsolatedQaWorkspace(manifestPath: string, seedRef: string): Promise<IsolatedQaWorkspace> {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  return { seedRef: seedRef.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), manifestPath, tempDir: path.dirname(manifestPath), manifest };
}

export async function cleanupIsolatedQaWorkspace(workspace: IsolatedQaWorkspace | undefined, testInfo?: TestInfo) {
  if (!workspace) return;
  async function retainCleanup(name: string, payload: Record<string, unknown>) {
    if (!testInfo) return;
    const files = payload.private_file_cleanup as { targets?: { artifact_id: string }[]; deleted?: unknown[]; failed?: unknown[] } | undefined;
    await testInfo.attach(name, { contentType: "application/json", body: JSON.stringify({
      redacted: true, expected_tenant: workspace?.manifest.tenant, expected_seed_ref: workspace?.seedRef, action: payload.action, tenant: payload.tenant, ownership: payload.ownership,
      deleted: payload.deleted, verified_absent: payload.verified_absent,
      private_files: { planned: files?.targets?.length ?? 0, deleted: files?.deleted?.length ?? 0,
        failed: files?.failed?.length ?? 0, artifact_ids: files?.targets?.map(item => item.artifact_id) ?? [] },
    }, null, 2) });
  }
  await runWorkspaceCommand(["--seed-ref", workspace.seedRef, "--cleanup", "--dry-run", "--output-file", workspace.manifestPath]);
  const plan = JSON.parse(await readFile(workspace.manifestPath, "utf8"));
  await retainCleanup("workspace-cleanup-dry-run", plan);
  if (plan.action !== "cleanup_dry_run" || plan.tenant?.code !== workspace.manifest.tenant.code
    || plan.tenant?.id !== workspace.manifest.tenant.id || plan.ownership?.seed_ref !== workspace.seedRef) {
    throw new Error(`Workspace cleanup plan was not ownership verified: ${workspace.seedRef}`);
  }
  await runWorkspaceCommand([
    "--seed-ref", workspace.seedRef,
    "--cleanup",
    "--confirm-private-file-delete",
    "--output-file", workspace.manifestPath,
  ]);
  const cleanup = JSON.parse(await readFile(workspace.manifestPath, "utf8"));
  await retainCleanup("workspace-cleanup-result", cleanup);
  if (cleanup.tenant?.id !== workspace.manifest.tenant.id || !cleanup.verified_absent) throw new Error(`Workspace cleanup was not verified: ${workspace.seedRef}`);
  await rm(workspace.manifestPath, { force: true });
  try {
    await rmdir(workspace.tempDir);
  } catch (error) {
    // Other evidence may share the directory and must remain untouched.
    if ((error as NodeJS.ErrnoException).code !== "ENOTEMPTY") throw error;
  }
}

export function workspacePersona(workspace: IsolatedQaWorkspace, role: "hr_admin" | "hr_checker" | "manager" | "manager_b" | "employee" | "tenant_admin"): Persona {
  return { username: workspace.manifest.credentials[role].username, password: "Password@123" };
}

export function workspacePlatformPersona(workspace: IsolatedQaWorkspace): Persona {
  return { username: workspace.manifest.platform_admin.username, password: "Password@123" };
}

export function workspaceCleanupPlatformPersona(workspace: IsolatedQaWorkspace): Persona {
  return { username: workspace.manifest.platform_cleanup_admin.username, password: "Password@123" };
}

export async function resolveEmployeeById(
  request: APIRequestContext,
  employeeId: string,
) {
  const response = await request.get(`/api/hr-admin/employees/${employeeId}`);
  if (!response.ok()) throw new Error(`Employee ${employeeId} lookup failed (${response.status()}).`);
  const employee = await response.json();
  if (employee.id !== employeeId) throw new Error(`Employee lookup returned ${employee.id ?? "no id"}; expected ${employeeId}.`);
  return employee;
}

export async function findExactIdInPaginatedResults(
  request: APIRequestContext,
  firstUrl: string,
  expectedId: string,
) {
  let nextUrl: string | null = firstUrl;
  while (nextUrl) {
    const response = await request.get(nextUrl);
    if (!response.ok()) throw new Error(`Paginated request failed (${response.status()}): ${nextUrl}`);
    const payload = await response.json();
    const rows = Array.isArray(payload) ? payload : payload.results ?? [];
    const match = rows.find((row: { id?: string }) => row.id === expectedId);
    if (match) return match;
    nextUrl = typeof payload.next === "string" && payload.next ? payload.next : null;
  }
  throw new Error(`Object ${expectedId} was not present in paginated results.`);
}
