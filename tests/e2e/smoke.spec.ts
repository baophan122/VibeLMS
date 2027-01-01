import { test, expect } from "@playwright/test";

test.describe("VibeLMS smoke suite", () => {
  test("health endpoint reports ok and database healthy", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBeTruthy();
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.db).toBe("ok");
  });

  test("unauthenticated users visiting /vocab redirect to /login", async ({ page }) => {
    await page.goto("/vocab");
    await expect(page).toHaveURL(/\/login/);
  });

  test("admin login, vocab heatmap/print, classroom analytics, and admin console render", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByLabel(/Email address/i).fill("admin@vibelms.local");
    await page.getByLabel(/^Password/i).fill("Admin123!");
    await page.getByRole("button", { name: /Sign in/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/vocab");
    await expect(page.getByText(/12-Week Study Activity/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /Import Deck/i })).toBeVisible();

    await page.goto("/admin");
    await expect(page.getByRole("button", { name: /Styling & Branding/i })).toBeVisible();
    await page.getByRole("button", { name: /Audit Log/i }).click();
    await expect(page.getByText(/Action/i).first()).toBeVisible();

    await page.goto("/ielts");
    await expect(page.getByRole("heading", { name: "IELTS Practice" })).toBeVisible();
  });
});
