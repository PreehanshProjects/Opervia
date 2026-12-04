import { test, expect, type Page } from "@playwright/test";
import { goTo } from "./nav";

async function demo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await expect(
    page.getByRole("heading", { name: "A clearer picture." }),
  ).toBeVisible();
}

test("money comes in one way: from a customer's account, invoices and old balances side by side", async ({
  page,
}) => {
  await demo(page);
  await goTo(page, "Customers");
  await page.locator(".customer-card", { hasText: "Coastal Kitchen" }).click();
  await expect(
    page.getByRole("heading", { name: "Coastal Kitchen" }),
  ).toBeVisible();
  await page
    .locator(".account-actions")
    .getByRole("button", { name: "Receive payment" })
    .click();
  const dialog = page.getByRole("dialog");
  // Opened from the account, so already on this customer.
  await expect(dialog.getByLabel("Customer")).toHaveValue(/.+/);
  const opening = dialog.locator(".receive-invoice.is-opening");
  await expect(opening).toContainText("Before Opervia");
  await expect(opening).toContainText("Rs 3,200.00");

  // An invoice can be picked and swapped back out.
  await dialog.getByRole("button", { name: /OP-1003/ }).click();
  await expect(
    dialog.getByRole("heading", { name: "Coastal Kitchen" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Choose another invoice" }).click();

  // The old balance pays in the same dialog.
  await opening.click();
  await expect(dialog).toContainText("Still owed: Rs 3,200.00");
  await dialog.getByLabel("Amount (MUR)").fill("200");
  await dialog.getByRole("button", { name: "Save payment" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("Payment received");

  await goTo(page, "Transactions");
  await page
    .locator(".transactions-table tbody tr")
    .last()
    .getByRole("button")
    .click();
  const detail = page.getByRole("dialog", { name: "Payment details" });
  await expect(detail).toContainText("OPENING BALANCE PAYMENT");
  await expect(detail).toContainText(" · Cash");
  await expect(detail).not.toContainText("�");
});

test("an invoice item's section stays open while it is emptied", async ({
  page,
}) => {
  await demo(page);
  await page.getByRole("button", { name: "New invoice", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator(".item-section summary").first().click();
  const section = dialog.getByLabel("Item 1 section");
  await section.fill("A");
  await section.press("Backspace");
  await expect(section).toBeVisible();
  await expect(section).toBeFocused();
  await expect(dialog.locator(".item-section").first()).toHaveAttribute(
    "open",
    "",
  );
});

test("the overview counts one expense in the singular", async ({ page }) => {
  await demo(page);
  // The count belongs to the all-time view; phones show the figure without
  // its hint, so the wording is what is tested.
  await page.getByRole("button", { name: "All time" }).click();
  await expect(page.getByText("1 expense recorded")).toBeAttached();
});
