import { test, expect, type Page } from "@playwright/test";

async function demo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await expect(
    page.getByRole("heading", { name: "A clearer picture." }),
  ).toBeVisible();
}

async function nav(page: Page, name: string) {
  await page
    .locator(
      (page.viewportSize()?.width ?? 1280) <= 760 ? ".bottom-nav" : ".sidebar",
    )
    .getByRole("button", { name, exact: true })
    .click();
}

test("a chosen invoice can be swapped, and the opening balance keeps the customer", async ({
  page,
}) => {
  await demo(page);
  await page
    .getByRole("button", { name: "Receive payment", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Sample Restaurant/ }).click();
  await expect(
    dialog.getByRole("heading", { name: "Sample Restaurant" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Choose another invoice" }).click();
  await expect(
    dialog.getByRole("button", { name: /Coastal Kitchen/ }),
  ).toBeVisible();

  await dialog
    .getByLabel("Customer")
    .selectOption({ label: "Coastal Kitchen" });
  await dialog
    .getByRole("button", { name: "Receive against an opening balance" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("View customer")).toHaveValue(/.+/);
  await expect(page.locator(".opening-card")).toContainText("Coastal Kitchen");

  // Record against it, then open it from Transactions.
  await page.getByRole("button", { name: "Record payment" }).click();
  await page.locator(".opening-card").getByLabel("Amount (MUR)").fill("200");
  await page
    .locator(".opening-card")
    .getByRole("button", { name: "Save payment" })
    .click();
  await expect(page.locator(".toast")).toBeVisible();
  await nav(page, "Transactions");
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
  // Phones show the figure without its hint; the wording is what is tested.
  await expect(page.getByText("1 expense recorded")).toBeAttached();
});
