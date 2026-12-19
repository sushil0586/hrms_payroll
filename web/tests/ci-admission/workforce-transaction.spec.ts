import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(process.env.HRMS_ADMISSION_MANIFEST!, "utf8"));
const password = process.env.HRMS_ADMISSION_PASSWORD!;

async function signIn(page: Page, role: "employee" | "manager") {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
  await page.getByLabel("Username or email").fill(manifest.credentials[role].username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const response = page.waitForResponse((r) => r.url().endsWith("/api/auth/login") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  expect((await response).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login/);
  console.log(`WORKFORCE_STAGE ${role}-login-ok`);
}

test("employee correction and manager approval", async ({ page }) => {
  await signIn(page, "employee");
  await page.goto("/ess/attendance?month=2028-02&day=2028-02-09");
  await expect(page.getByRole("heading", { name: "Attendance", exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  console.log("WORKFORCE_STAGE employee-workspace-ok");
  await page.getByRole("button", { name: "Request correction for this day" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  console.log("WORKFORCE_STAGE correction-dialog-open");
  await dialog.getByRole("textbox", { name: "Reason", exact: true }).fill("CI admission synthetic correction");
  await dialog.getByLabel("Requested check-in", { exact: true }).fill("2028-02-09T09:00");
  await dialog.getByLabel("Requested check-out", { exact: true }).fill("2028-02-09T17:00");
  console.log("WORKFORCE_STAGE correction-fields-entered");
  const submitted = page.waitForResponse((r) => r.url().endsWith("/api/me/attendance-regularizations") && r.request().method() === "POST");
  await dialog.getByRole("button", { name: "Submit correction" }).click();
  const submission = await submitted;
  console.log(`WORKFORCE_SUBMIT_HTTP_STATUS ${submission.status()}`);
  expect(submission.status()).toBe(201);
  const correction = await submission.json();
  expect(correction.id).toBeTruthy();
  console.log("WORKFORCE_STAGE correction-submitted");
  await page.context().clearCookies();
  await signIn(page, "manager");
  await page.goto(`/mss/approvals?queue=attendance&regId=${correction.id}`);
  await expect(page.getByRole("heading", { name: "Manager approvals" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  console.log("WORKFORCE_STAGE manager-workspace-ok");
  await page.locator(".mss-selected-review-band").getByRole("button", { name: "Review", exact: true }).click();
  const review = page.getByRole("dialog");
  await review.getByLabel("Decision note").fill("CI admission synthetic approval");
  const decision = page.waitForResponse((r) => r.url().endsWith(`/api/manager/attendance-regularizations/${correction.id}/approve`) && r.request().method() === "POST");
  await review.getByRole("button", { name: "Approve request" }).click();
  const approved = await decision;
  console.log(`WORKFORCE_APPROVE_HTTP_STATUS ${approved.status()}`);
  expect(approved.status()).toBe(200);
  console.log("WORKFORCE_STAGE correction-approved");
});
