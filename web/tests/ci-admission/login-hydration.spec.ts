import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(process.env.HRMS_ADMISSION_MANIFEST!, "utf8"));
const password = process.env.HRMS_ADMISSION_PASSWORD!;

test("HR login with delayed hydration", async ({ page }) => {
  let releaseScripts!: () => void;
  const scriptsReleased = new Promise<void>((resolve) => { releaseScripts = resolve; });
  let nativeNavigation = false;
  let initialNavigationComplete = false;
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await scriptsReleased;
    await route.continue();
  });
  page.on("request", (request) => {
    if (initialNavigationComplete && request.isNavigationRequest() && request.method() === "GET") {
      nativeNavigation = true;
    }
  });
  try {
    await page.goto("/login", { waitUntil: "commit" });
    initialNavigationComplete = true;
    const submit = page.getByRole("button", { name: "Sign in", exact: true });
    await expect(submit).toBeVisible();
    const disabled = await submit.isDisabled();
    console.log(`HYDRATION_SUBMIT_DISABLED ${disabled}`);
    await submit.evaluate((button: HTMLButtonElement) => button.click());
    await page.waitForTimeout(500);
    console.log(`HYDRATION_NATIVE_GET ${nativeNavigation}`);
    expect(disabled).toBe(true);
    expect(nativeNavigation).toBe(false);
  } finally {
    releaseScripts();
  }
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
  await page.getByLabel("Username or email").fill(manifest.credentials.hr_admin.username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const loginResponse = page.waitForResponse((response) => response.url().endsWith("/api/auth/login") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const status = (await loginResponse).status();
  console.log(`ADMISSION_LOGIN_HTTP_STATUS ${status}`);
  expect(status).toBe(200);
  await page.goto("/hr-admin");
  await expect(page.getByRole("heading", { name: "HR Control Center" })).toBeVisible();
  console.log("HYDRATION_AUTHENTICATED_WORKSPACE true");
});
