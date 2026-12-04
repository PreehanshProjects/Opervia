import { test, expect, type Page } from "@playwright/test";

/**
 * WhatsApp itself is outside the app, so these tests stand where it would:
 * links handed to it are recorded instead of opened, and the share sheet is a
 * stand-in that keeps the file it was given.
 */
async function demo(page: Page, { share = true } = {}) {
  await page.addInitScript((share) => {
    const w = window as unknown as Record<string, unknown>;
    w.__opened = [];
    window.open = (url?: string | URL) => {
      (w.__opened as string[]).push(String(url));
      return null;
    };
    navigator.canShare = () => share;
    navigator.share = async (data?: ShareData) => {
      const file = data!.files![0];
      const bytes = new Uint8Array(await file.arrayBuffer());
      let body = "";
      for (const b of bytes) body += String.fromCharCode(b);
      w.__shared = {
        name: file.name,
        type: file.type,
        size: file.size,
        head: body.slice(0, 5),
        body,
        text: data!.text,
      };
    };
  }, share);
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await expect(
    page.getByRole("heading", { name: "A clearer picture." }),
  ).toBeVisible();
}

const opened = (page: Page) =>
  page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);

test("who's late ages overdue invoices and reminds in one tap", async ({
  page,
}) => {
  await demo(page);
  await page.getByRole("button", { name: "See who's late" }).click();
  await expect(
    page.getByRole("heading", { name: "Who's late." }),
  ).toBeVisible();
  const summary = page.getByLabel("Overdue totals");
  await expect(summary).toContainText("Rs 1,740.00");
  await expect(summary).toContainText("1 invoice · 1 customer");
  // A balance from before Opervia has no due date, so it is not late.
  await expect(page.locator(".late-note")).toContainText("Rs 3,200.00");
  const row = page.locator(".late-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Coastal Kitchen");
  await expect(row).toContainText(/OP-1003 · \d+ days? late/);

  await row.getByRole("button", { name: "Remind on WhatsApp" }).click();
  const link = decodeURIComponent((await opened(page)).at(-1)!);
  expect(link).toMatch(/^https:\/\/wa\.me\/\?text=/);
  expect(link).toContain("friendly reminder from Demo business");
  expect(link).toMatch(/OP-1003 for Rs\s1,740\.00/);

  // The row opens the customer's account.
  await row.locator(".late-open").click();
  await expect(
    page.getByRole("heading", { name: "Coastal Kitchen" }),
  ).toBeVisible();
});

test("an invoice goes out as an A4 PDF with its message", async ({ page }) => {
  await demo(page);
  await page.getByRole("button", { name: "View OP-1001" }).click();
  await page.getByRole("button", { name: "Send on WhatsApp" }).click();
  await expect(page.locator(".toast")).toContainText("Invoice sent");
  const shared = await page.evaluate(
    () => (window as unknown as { __shared: Record<string, unknown> }).__shared,
  );
  expect(shared.name).toBe("OP-1001 Sample Restaurant.pdf");
  expect(shared.type).toBe("application/pdf");
  expect(shared.head).toBe("%PDF-");
  // A real document, not a picture of one: small, titled, and in text.
  expect(shared.size as number).toBeLessThan(60_000);
  expect(shared.body).toContain("/Title (Invoice OP-1001)");
  expect(shared.body).toContain("/Font");
  expect(shared.body).not.toContain("/Subtype /Image");
  expect(shared.text).toMatch(/Rs\s865\.00 is still owed; it is due by/);
});

test("without a share sheet, the PDF downloads and WhatsApp opens ready", async ({
  page,
}) => {
  await demo(page, { share: false });
  await page.getByRole("button", { name: "View OP-1001" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Send on WhatsApp" }).click();
  expect((await download).suggestedFilename()).toBe(
    "OP-1001 Sample Restaurant.pdf",
  );
  await expect(page.locator(".toast")).toContainText("Attach it in WhatsApp");
  expect(decodeURIComponent((await opened(page)).at(-1)!)).toContain(
    "here is invoice OP-1001",
  );
});
