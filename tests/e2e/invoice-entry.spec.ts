import { test, expect } from "@playwright/test";

test("invoice lines go in fast: the Enter key walks each line, past items return in one tap", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await page.getByRole("button", { name: "New invoice", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Customer", exact: true })
    .selectOption({ label: "Sample Restaurant" });

  // What, how many, at what price — then the next line starts on its own.
  await dialog.getByLabel("Item 1 description").fill("Crate of carrots");
  await dialog.getByLabel("Item 1 description").press("Enter");
  await expect(dialog.getByLabel("Item 1 quantity")).toBeFocused();
  await page.keyboard.type("3");
  await page.keyboard.press("Enter");
  await expect(dialog.getByLabel("Item 1 price")).toBeFocused();
  await page.keyboard.type("80");
  await page.keyboard.press("Enter");
  await expect(dialog.getByLabel("Item 2 description")).toBeFocused();

  // A line billed before comes back whole, into the empty line, cursor on qty.
  await dialog.getByRole("button", { name: /^Add Roma tomatoes/ }).click();
  await expect(dialog.getByLabel("Item 2 description")).toHaveValue(
    "Roma tomatoes",
  );
  await expect(dialog.getByLabel("Item 2 unit")).toHaveValue("kg");
  await expect(dialog.getByLabel("Item 2 quantity")).toBeFocused();
  await page.keyboard.type("2");

  // A section written once carries down to the next line.
  await dialog.locator(".item-section summary").nth(1).click();
  await dialog.getByLabel("Item 2 section").fill("Kitchen");
  await dialog.getByRole("button", { name: /^Add Fresh basil/ }).click();
  await expect(dialog.locator(".item-row").nth(2)).toContainText("Kitchen");

  // 3 × 80 + 2 × 120 + 1 × 500
  const total =
    testInfo.project.name === "mobile"
      ? dialog.locator(".footer-summary")
      : dialog.locator(".total-line");
  await expect(total).toContainText("Rs 980.00");
  if (testInfo.project.name === "mobile")
    await expect(total).toContainText("3 items");
  await dialog
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(dialog.locator(".paper-grand")).toContainText("980.00");
});
