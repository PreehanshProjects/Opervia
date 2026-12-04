import { test, expect, type Page } from "@playwright/test";
import { goTo } from "./nav";

async function demo(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    window.open = () => null;
    navigator.canShare = () => true;
    navigator.share = async (data?: ShareData) => {
      const file = data!.files![0];
      let body = "";
      for (const b of new Uint8Array(await file.arrayBuffer()))
        body += String.fromCharCode(b);
      w.__shared = { name: file.name, text: data!.text, body };
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await expect(
    page.getByRole("heading", { name: "A clearer picture." }),
  ).toBeVisible();
}

test("a credit note corrects a part-paid invoice without changing it", async ({
  page,
}) => {
  await demo(page);
  await page.getByRole("button", { name: "View OP-1001" }).click();
  const dialog = page.getByRole("dialog");
  // Money has moved, so the invoice cannot be edited; a credit note can.
  await expect(
    dialog.getByRole("button", { name: "Edit", exact: true }),
  ).toHaveCount(0);
  await dialog
    .getByRole("button", { name: "Credit note", exact: true })
    .click();
  const form = dialog.locator(".credit-form");
  await expect(form).toContainText("Rs 865.00");
  await form.getByLabel("Amount to credit (MUR)").fill("100");
  await form.getByLabel("Reason").fill("Two crates returned damaged");
  await form.getByRole("button", { name: "Issue credit note" }).click();
  await expect(page.locator(".toast")).toContainText("Credit note issued");

  const totals = dialog.locator(".paper-totals");
  await expect(totals).toContainText("Credit notes");
  await expect(totals).toContainText("Rs 765.00");
  const history = dialog.locator(".credit-history");
  await expect(history).toContainText("CN-1001");
  await expect(history).toContainText("Two crates returned damaged");

  // The credit note is its own document: shown, printed, sent.
  await history.getByRole("button", { name: "View CN-1001" }).click();
  await expect(dialog.locator(".paper-title")).toContainText("CREDIT NOTE");
  await expect(dialog.locator(".paper-title")).toContainText("OP-1001");
  await dialog
    .locator(".credit-view-bar")
    .getByRole("button", { name: "Send on WhatsApp" })
    .click();
  await expect(page.locator(".toast")).toContainText("Invoice sent");
  const shared = await page.evaluate(
    () => (window as unknown as { __shared: Record<string, string> }).__shared,
  );
  expect(shared.name).toBe("CN-1001 Sample Restaurant.pdf");
  expect(shared.text).toContain("credit note CN-1001");
  expect(shared.text).toMatch(/now Rs\s765\.00/);
  expect(shared.body).toContain("/Title (Credit note CN-1001)");
  await dialog.getByRole("button", { name: "Back to invoice" }).click();
  await expect(dialog.locator(".paper-title")).toContainText("INVOICE");

  // Crediting the rest settles it, and the invoice reads Credited.
  await dialog
    .getByRole("button", { name: "Credit note", exact: true })
    .click();
  await form.getByLabel("Amount to credit (MUR)").fill("765");
  await form.getByLabel("Reason").fill("Order cancelled");
  await form.getByRole("button", { name: "Issue credit note" }).click();
  await expect(dialog.locator(".print-toolbar .badge")).toHaveText("Credited");
  await expect(
    dialog.getByRole("button", { name: "Credit note", exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Record payment" }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close dialog" }).click();

  // The customer's account shows both, as credits.
  await goTo(page, "Customers");
  await page
    .locator(".customer-card", { hasText: "Sample Restaurant" })
    .click();
  const ledger = page.locator(".ledger-table");
  await expect(ledger).toContainText("CN-1001");
  await expect(ledger).toContainText("CN-1002");
  await expect(page.locator(".ledger-summary h2")).toHaveText("Rs 0.00");
});

test("an invoice with nothing paid is corrected by editing, not a credit note", async ({
  page,
}) => {
  await demo(page);
  await page.getByRole("button", { name: "View OP-1003" }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("button", { name: "Edit", exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Credit note", exact: true }),
  ).toHaveCount(0);
});

test("home shows this month against last, with all time one tap away", async ({
  page,
}) => {
  await demo(page);
  const month = new Date().toLocaleDateString("en-GB", { month: "long" });
  await expect(
    page.getByRole("button", { name: "This month" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".period-bar")).toContainText(`Billed in ${month}`);
  await expect(page.locator(".stats-grid")).toContainText(
    `Received in ${month}`,
  );
  await expect(page.locator(".stats-grid")).toContainText("Not profit.");
  await page.getByRole("button", { name: "All time" }).click();
  await expect(page.locator(".stats-grid")).toContainText("Payments received");
  await expect(page.locator(".stats-grid")).toContainText("Rs 1,700.00");
});
