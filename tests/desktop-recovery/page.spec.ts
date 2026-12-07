import { test, expect } from "@playwright/test";

for (const withSession of [false, true]) {
  test(`database outage provides a reload action with session=${withSession}`, async ({ page, context }, testInfo) => {
    if (withSession) await context.addCookies([{ name: "industry_session", value: "desktop-recovery-test-session", url: testInfo.project.use.baseURL! }]);
    // A cookie makes the root layout query the DB, exercising global-error too.
    const path = withSession ? "/install" : "/";
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "页面暂时无法打开", exact: true })).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("连接或服务出现异常，请稍后重新加载页面。");
    await expect(page.locator("body")).not.toContainText("Prisma");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const navigated = page.waitForEvent("framenavigated", frame => frame === page.mainFrame());
    await page.getByRole("button", { name: "重新加载页面", exact: true }).click();
    await navigated;
    await expect(page.getByRole("heading", { name: "页面暂时无法打开", exact: true })).toBeVisible();
    expect((await context.cookies()).some(cookie => cookie.name === "industry_session")).toBe(withSession);
    await page.screenshot({ path: testInfo.outputPath(`page-error-session-${withSession}.png`), fullPage: true });
    // Public pages become usable again when a stale session cookie is removed.
    await context.clearCookies();
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "登录知线", exact: true })).toBeVisible();
    await page.goto("/install");
    await expect(page.getByRole("heading", { name: /把知线，\s*带到你的设备上。/ })).toBeVisible();
  });
}
