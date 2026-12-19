import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(process.env.HRMS_ADMISSION_MANIFEST!, "utf8"));
const password = process.env.HRMS_ADMISSION_PASSWORD!;

test.describe.configure({ mode: "serial" });
async function signIn(page: Page, role: string) {
  console.log("ADMISSION_STAGE login-open");
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  console.log("ADMISSION_STAGE login-fill");
  await page.getByLabel("Username or email").fill(manifest.credentials[role].username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  console.log("ADMISSION_STAGE login-submit");
  const response = page.waitForResponse((r) => r.url().endsWith("/api/auth/login") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const loginStatus = (await response).status();
  console.log(`ADMISSION_LOGIN_HTTP_STATUS ${loginStatus}`);
  expect(loginStatus).toBe(200);
  console.log("ADMISSION_STAGE login-response-ok");
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30000 });
  console.log("ADMISSION_STAGE login-complete");
}

test("HR login form, workspace and persisted attendance edit", async ({ page }) => {
  await signIn(page, "hr_admin");
  console.log("ADMISSION_STAGE hr-workspace");
  await page.goto("/hr-admin");
  await expect(page.getByRole("heading", { name: "HR Control Center" })).toBeVisible({ timeout: 30000 });
  console.log("ADMISSION_STAGE attendance-patch");
  const response = await page.request.patch(`/api/hr-admin/attendance-records/${manifest.admission_attendance_id}`, {
    data: { notes: "CI admission synthetic note" },
  });
  expect(response.status()).toBe(200);
});

test("manager login form and workspace", async ({ page }) => {
  await signIn(page, "manager");
  await page.goto("/mss/approvals");
  await expect(page.getByRole("heading", { name: "Manager approvals" })).toBeVisible({ timeout: 30000 });
});

test("employee login form and workspace", async ({ page }) => {
  await signIn(page, "employee");
  await page.goto("/ess");
  await expect(page.getByRole("heading", { name: "My workspace" })).toBeVisible({ timeout: 30000 });
});
