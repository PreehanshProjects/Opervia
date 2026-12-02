import { test, expect, type Page } from "@playwright/test";

async function demo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
}
async function nav(page: Page, name: string) {
  if (name === "Settings")
    return page.getByRole("button", { name, exact: true }).click();
  const mobile = (page.viewportSize()?.width ?? 1280) <= 760;
  if (mobile && name === "Ledger") {
    await page
      .locator(".bottom-nav")
      .getByRole("button", { name: "Transactions" })
      .click();
    await page
      .getByRole("button", { name: "Customer balances", exact: true })
      .click();
    return;
  }
  await page
    .locator(mobile ? ".bottom-nav" : ".sidebar nav")
    .getByRole("button", {
      name: new RegExp(`^${name === "Ledger" ? "Customer balances" : name}`),
    })
    .click();
}

test("batch expenses keep unfinished work, duplicate, total precisely, and save together", async ({
  page,
}) => {
  await demo(page);
  await nav(page, "Expenses");
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Record an expense" });
  await dialog.getByLabel("Description", { exact: true }).fill("Batch fuel");
  await dialog.getByLabel("Amount (MUR)").fill("10.10");
  await dialog
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("Transport");
  await dialog.getByLabel("Date", { exact: true }).fill("2026-01-02");
  await dialog.getByRole("button", { name: "Add another expense" }).click();
  const second = dialog.getByRole("region", { name: "Expense 2", exact: true });
  await expect(second.getByLabel("Date", { exact: true })).toHaveValue(
    "2026-01-02",
  );
  await expect(second.getByLabel("Category")).toHaveValue("Transport");
  await expect(second.getByLabel("Description", { exact: true })).toBeFocused();
  await second.getByLabel("Description", { exact: true }).fill("Batch packing");
  await second.getByLabel("Amount (MUR)").fill("20.20");
  await expect(dialog.locator(".entry-summary")).toContainText("Rs 30.30");
  await dialog.getByRole("button", { name: "Duplicate expense 2" }).click();
  await expect(dialog.locator(".entry-summary")).toContainText("Rs 50.50");
  await dialog.getByRole("button", { name: "Remove expense 3" }).click();
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  await expect(
    dialog.getByLabel("Description", { exact: true }).first(),
  ).toHaveValue("Batch fuel");
  await expect(
    dialog.getByLabel("Description", { exact: true }).nth(1),
  ).toHaveValue("Batch packing");
  await dialog
    .getByRole("button", { name: "Save 2 expenses", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".expense-table tbody tr")).toHaveCount(3);
  await expect(page.locator(".toast")).toContainText("2 expenses recorded");
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  await dialog.getByRole("button", { name: "Batch fuel", exact: true }).click();
  await expect(dialog.getByLabel("Amount (MUR)")).toHaveValue("10.1");
  await dialog.getByLabel("Description", { exact: true }).fill("Next receipt");
  await dialog.getByRole("button", { name: "Save & add more" }).click();
  await expect(dialog.locator(".success")).toContainText(
    "Ready for the next one",
  );
  await expect(dialog.getByLabel("Description", { exact: true })).toHaveValue(
    "",
  );
  await expect(dialog.getByLabel("Amount (MUR)")).toHaveValue("");
  await expect(dialog.getByLabel("Category")).toHaveValue("Transport");
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.locator(".expense-table tbody tr")).toHaveCount(4);
});

test("invalid batch stays editable, and expense edits require an explicit discard", async ({
  page,
}) => {
  await demo(page);
  await nav(page, "Expenses");
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Description", { exact: true })
    .fill("Incomplete receipt");
  await dialog.getByRole("button", { name: "Save & add more" }).click();
  await expect(dialog.getByLabel("Amount (MUR)")).toBeFocused();
  await expect(dialog.getByLabel("Description", { exact: true })).toHaveValue(
    "Incomplete receipt",
  );
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.locator(".expense-table tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Edit Delivery fuel" }).click();
  const edit = page.getByRole("dialog", { name: "Edit this expense" });
  await edit.getByLabel("Amount (MUR)").fill("1");
  await edit.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Keep editing", exact: true }).click();
  await expect(edit.getByLabel("Amount (MUR)")).toHaveValue("1");
  await edit.getByRole("button", { name: "Close dialog" }).click();
  await page
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe(
    "hidden",
  );
});

test("all mobile entry screens fit small phones with readable controls and reachable actions", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile");
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.evaluate(() => sessionStorage.clear());
    await page.getByLabel("Password", { exact: true }).fill("test-password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
      "type",
      "text",
    );
    await page.getByRole("button", { name: "Explore the demo" }).click();
    const check = async (name: string) => {
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name,
      ).toBe(true);
      const problems = await page
        .locator("input:visible, select:visible, textarea:visible")
        .evaluateAll((elements) =>
          elements
            .filter((element) => {
              const box = element.getBoundingClientRect();
              return (
                parseFloat(getComputedStyle(element).fontSize) < 16 ||
                box.width < 44 ||
                box.left < -1 ||
                box.right > innerWidth + 1
              );
            })
            .map((element) => element.outerHTML.slice(0, 150)),
        );
      expect(problems, name).toEqual([]);
    };
    await check("overview");
    await nav(page, "Expenses");
    await check("expense list");
    await page.getByRole("button", { name: /^Filters/ }).click();
    await check("expense filters");
    await page
      .getByRole("button", { name: "Add expense", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeFocused();
    await check("expense form");
    await page.screenshot({
      path: `test-results/mobile-${width}-expense-entry.png`,
    });
    await dialog.getByRole("button", { name: "Close dialog" }).click();
    await nav(page, "Customers");
    await page
      .getByRole("button", { name: "Add customer", exact: true })
      .click();
    await check("customer form");
    await dialog.getByRole("button", { name: "Close dialog" }).click();
    await nav(page, "Invoices");
    await page
      .getByRole("button", { name: "New invoice", exact: true })
      .click();
    await check("invoice form");
    await dialog.getByLabel("Item 1 description").fill("Mobile invoice item");
    await dialog.getByRole("button", { name: "Add item", exact: true }).click();
    await expect(dialog.getByLabel("Item 2 description")).toBeFocused();
    await check("second invoice item");
    await page.screenshot({
      path: `test-results/mobile-${width}-invoice-entry.png`,
    });
    await dialog.getByRole("button", { name: "Close dialog" }).click();
    await nav(page, "Transactions");
    await check("transactions screen");
    await page.getByRole("button", { name: /^Filters/ }).click();
    await check("transactions filters");
    await nav(page, "Ledger");
    await page.getByRole("button", { name: /^Filters/ }).click();
    await check("ledger filters");
    await nav(page, "Settings");
    await check("settings form");
    await page.getByLabel("Business name", { exact: true }).fill("Mobile test");
    await page.getByLabel("Payment terms").scrollIntoViewIfNeeded();
    const save = await page
      .getByRole("button", { name: "Save details" })
      .boundingBox();
    const bottomNav = await page.locator(".bottom-nav").boundingBox();
    expect(save!.y + save!.height).toBeLessThanOrEqual(bottomNav!.y);
    await page.getByRole("button", { name: "Save details" }).click();
  }
  expect(errors).toEqual([]);
});

test("short mobile viewports and dark mode keep expense actions above the keyboard area", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile");
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await demo(page);
  await nav(page, "Expenses");
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await page.setViewportSize({ width: 390, height: 420 });
  await dialog.getByLabel("Description", { exact: true }).fill("Keyboard test");
  await dialog.getByLabel("Amount (MUR)").fill("25");
  const save = dialog.getByRole("button", {
    name: "Save expense",
    exact: true,
  });
  await expect(save).toBeInViewport();
  await page.screenshot({ path: "test-results/mobile-keyboard-dark.png" });
  await save.click();
  await expect(dialog).toHaveCount(0);
});

test("customer entry protects edits and opening-balance payments stay easy to repeat", async ({
  page,
}) => {
  await demo(page);
  await nav(page, "Customers");
  await page.getByRole("button", { name: "Add customer", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Customer name").fill("Mobile balance customer");
  await dialog
    .locator("summary")
    .filter({ hasText: "Opening balance" })
    .click();
  await dialog.getByLabel("Amount owed (MUR)").fill("1200");
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Keep editing", exact: true }).click();
  await dialog.getByRole("button", { name: "Save customer" }).click();
  await nav(page, "Ledger");
  await page
    .getByRole("combobox", { name: "View customer" })
    .selectOption({ label: "Mobile balance customer" });
  await page
    .getByRole("button", { name: "Record payment", exact: true })
    .click();
  await page.getByLabel("Amount (MUR)").fill("200");
  await page.getByRole("button", { name: "Save payment", exact: true }).click();
  await expect(page.locator(".opening-card h3")).toContainText("1,000.00");
  await page
    .getByRole("button", { name: "Record payment", exact: true })
    .click();
  await expect(page.getByLabel("Amount (MUR)")).toHaveValue("1000");
  await page.getByRole("button", { name: "Save payment", exact: true }).click();
  await expect(page.locator(".opening-card")).toHaveCount(0);
});
