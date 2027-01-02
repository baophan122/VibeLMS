import { test, expect, type BrowserContext, type Page } from "@playwright/test";

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const ADMIN_EMAIL = env?.PLAYWRIGHT_ADMIN_EMAIL || "admin@vibelms.local";
const ADMIN_PASSWORD = env?.PLAYWRIGHT_ADMIN_PASSWORD || "Admin123!";
const ADMIN_NAME = "Admin User";
const DEFAULT_BASE_URL = env?.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000";

async function setEnglishLocaleCookie(context: BrowserContext, baseURL: string | undefined) {
  await context.addCookies([
    {
      name: "vibelms-locale",
      value: "en",
      url: baseURL ?? DEFAULT_BASE_URL,
    },
  ]);
}

async function signInAsAdmin(page: Page) {
  await page.goto("/login");

  if (new URL(page.url()).pathname.startsWith("/setup")) {
    await page.getByLabel(/Full name/i).fill(ADMIN_NAME);
    await page.getByLabel(/Email address/i).fill(ADMIN_EMAIL);
    await page.getByLabel(/^Password/i).fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: /Create Admin Account/i }).click();
  } else {
    await page.getByLabel(/Email address/i).fill(ADMIN_EMAIL);
    await page.getByLabel(/^Password/i).fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
  }

  await expect(page).toHaveURL(/\/dashboard/);
}

async function assertCorePageLayout(page: Page) {
  await expect(page.locator("main h1")).toHaveCount(1);
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);

  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow at ${page.url()}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

test.describe("VibeLMS smoke suite", () => {
  test("health endpoint reports ok and database healthy", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBeTruthy();
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.db).toBe("ok");
  });

  test("unauthenticated users visiting /vocab redirect to /login or /setup", async ({
    context,
    page,
    baseURL,
  }) => {
    await setEnglishLocaleCookie(context, baseURL);
    await page.goto("/vocab");
    await expect(page).toHaveURL(/\/(login|setup)/);
  });

  test("admin login/setup, dashboard, vocab, admin console, and ielts render without overflow", async ({
    context,
    page,
    baseURL,
  }) => {
    await setEnglishLocaleCookie(context, baseURL);
    await signInAsAdmin(page);
    await assertCorePageLayout(page);

    await page.goto("/vocab");
    await assertCorePageLayout(page);
    await expect(page.getByText(/12-Week Study Activity/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /Import Deck/i })).toBeVisible();

    await page.goto("/admin");
    await assertCorePageLayout(page);
    await expect(page.getByRole("tab", { name: /Styling & Branding/i })).toBeVisible();
    const auditTab = page.getByRole("tab", { name: /Audit Log/i });
    await auditTab.click();
    await expect(auditTab).toHaveAttribute("aria-selected", "true");
    if ((page.viewportSize()?.width ?? 1280) >= 768) {
      await expect(page.getByRole("columnheader", { name: /Action/i })).toBeVisible();
    }
    await assertCorePageLayout(page);

    await page.goto("/ielts");
    await assertCorePageLayout(page);
    await expect(page.getByRole("heading", { level: 1, name: /IELTS Practice/i })).toBeVisible();

    // Native /admin/tuition page renders without iframe or external CDN requests
    const externalRequests: string[] = [];
    const onRequest = (req: { url: () => string }) => {
      const url = req.url();
      if (url.startsWith("http") && !url.startsWith(new URL(page.url()).origin)) {
        externalRequests.push(url);
      }
    };
    page.on("request", onRequest);
    await page.goto("/admin/tuition");
    await assertCorePageLayout(page);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Export PNG/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Print \/ PDF/i })).toBeVisible();
    page.off("request", onRequest);
    expect(externalRequests).toEqual([]);

    // /classrooms/join renders manual join-code form when ?code= is omitted
    await page.goto("/classrooms/join");
    await assertCorePageLayout(page);
    await expect(page.getByRole("heading", { level: 1, name: /Join with Code/i })).toBeVisible();
    await expect(page.locator("form input")).toBeVisible();
    await expect(page.getByRole("button", { name: /Scan QR Code/i })).toBeVisible();
  });
});
