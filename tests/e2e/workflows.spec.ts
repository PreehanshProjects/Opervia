import { test, expect } from "@playwright/test";
test("customer, fractional invoice, settlement, ledger and print workflow", async ({
  page,
}, testInfo) => {
  // The longest workflow in the suite: settings, an invoice end to end, both
  // ledger readings, two exports, the blank sheet and an expense.
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await expect(
    page.getByRole("heading", { name: "A clearer picture." }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/${testInfo.project.name}-overview.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  // Mobile navigates from the bottom bar; Settings lives in the topbar there.
  const nav = async (name: string) => {
    if (testInfo.project.name === "mobile") {
      if (name === "Ledger") {
        await page
          .locator(".bottom-nav")
          .getByRole("button", { name: "Transactions" })
          .click();
        await page
          .getByRole("button", { name: "Customer ledger", exact: true })
          .click();
        return;
      }
      if (name === "Settings") {
        await page.getByRole("button", { name: "Settings" }).click();
        return;
      }
      await page
        .locator(".bottom-nav")
        .getByRole("button", { name: new RegExp(`^${name}`) })
        .click();
      return;
    }
    await page
      .locator(".sidebar nav")
      .getByRole("button", { name: new RegExp(`^${name}`) })
      .click();
  };
  await nav("Settings");
  await page
    .getByLabel("Business name", { exact: true })
    .fill("Sample Sole Trader");
  await page
    .getByLabel("Proprietor / registered person's name (optional)")
    .fill("Example Owner");
  await page
    .getByLabel("Business registration number (BRN)")
    .fill("TEST-INDIVIDUAL");
  await page.getByLabel("Telephone", { exact: true }).fill("0000 0000");
  await page.getByLabel("Bank name", { exact: true }).fill("Example Bank");
  await page
    .getByLabel("Account holder name", { exact: true })
    .fill("Example Owner");
  await page
    .getByLabel("Bank account number", { exact: true })
    .fill("000012340000");
  await page.getByRole("button", { name: "Save details" }).click();
  await nav("Customers");
  await page.getByRole("button", { name: "Add customer", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Customer name").fill("Test Restaurant");
  await dialog.getByLabel("Address", { exact: true }).fill("Port Louis");
  await dialog.getByRole("button", { name: "Save customer" }).click();
  await expect(dialog).not.toBeVisible();
  await nav("Invoices");
  await page.getByRole("button", { name: "New invoice", exact: true }).click();
  await dialog
    .getByRole("combobox", { name: "Customer", exact: true })
    .selectOption({ label: "Test Restaurant" });
  await dialog.getByLabel("Item 1 description").fill("Fresh herbs");
  await dialog.getByLabel("Item 1 quantity").fill("0.125");
  await dialog.getByLabel("Item 1 price").fill("60.04");
  await dialog.getByLabel("Item 1 unit").selectOption("kg");
  await dialog.getByLabel("Tax rate (%)").fill("15");
  await dialog.getByLabel("Deposit received").fill("2");
  await dialog
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(dialog.locator(".paper-grand")).toContainText("8.64");
  await expect(dialog.locator(".paper-header")).toContainText(
    "Sample Sole Trader",
  );
  await expect(dialog.locator(".paper-header")).toContainText(
    "TEST-INDIVIDUAL",
  );
  await expect(dialog.locator(".paper-bank")).toContainText("000012340000");
  await expect(dialog.locator(".paper-totals")).toContainText("6.64");
  await dialog.getByRole("button", { name: "Record payment" }).click();
  await dialog.getByLabel("Amount (MUR)").fill("6.64");
  await dialog.getByRole("button", { name: "Save payment" }).click();
  await expect(dialog.locator(".print-toolbar .badge")).toHaveText("Paid");
  await expect(dialog.locator(".paper-totals")).toContainText("0.00");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".app-main")).not.toBeVisible();
  await expect(dialog.locator(".invoice-paper")).toBeVisible();
  await page.screenshot({
    path: `test-results/${testInfo.project.name}-invoice-print.png`,
    fullPage: true,
  });
  await page.emulateMedia({ media: "screen" });
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await nav("Ledger");
  await page
    .getByRole("combobox", { name: "View customer" })
    .selectOption({ label: "Test Restaurant" });
  await expect(page.locator(".ledger-summary h2")).toContainText("0.00");
  await expect(page.locator("tbody tr")).toHaveCount(3);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toBe("opervia-ledger.csv");
  // The cash book is the other reading of the same book: money that actually
  // moved. The demo's own "Delivery fuel" expense proves the difference —
  // absent from a receivables ledger, present here.
  await expect(page.getByText("Delivery fuel")).toHaveCount(0);
  await page.getByRole("button", { name: "Cash book" }).click();
  await expect(page.locator(".ledger-summary span")).toHaveText(
    "NET CASH MOVEMENT",
  );
  // Expenses belong to no customer, so there is nothing to scope the book by.
  await expect(
    page.getByRole("combobox", { name: "View customer" }),
  ).toHaveCount(0);
  const expenseRow = page.locator("tbody tr", { hasText: "Delivery fuel" });
  await expect(expenseRow).toHaveCount(1);
  // The category is the entry, the description its second line — as on Expenses.
  await expect(expenseRow).toContainText("Transport");
  await page.screenshot({
    path: `test-results/${testInfo.project.name}-cash-book.png`,
    fullPage: true,
  });
  const cashCsv = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await cashCsv).suggestedFilename()).toBe("opervia-cash-book.csv");
  // Search reaches the second line of an entry — "fuel" lives in the expense
  // description, not in the category shown as the entry — and the figures
  // narrow with it rather than describing the unfiltered book.
  const figures = page.locator(".ledger-figures dd");
  const entries = await figures.nth(2).innerText();
  const moneyIn = await figures.nth(0).innerText();
  expect(moneyIn).not.toBe("Rs 0.00");
  await page
    .getByRole("textbox", { name: "Search the cash book" })
    .fill("fuel");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(figures.nth(2)).toHaveText("1");
  // Only an expense matched, so nothing came in over that set.
  await expect(figures.nth(0)).toHaveText("Rs 0.00");
  await page.getByRole("button", { name: "Clear filter", exact: true }).click();
  await expect(figures.nth(2)).toHaveText(entries);
  await expect(figures.nth(0)).toHaveText(moneyIn);
  // And back: the expense leaves again, and the customer filter returns.
  await page.getByRole("button", { name: "Customer account" }).click();
  await expect(page.getByText("Delivery fuel")).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "View customer" }),
  ).toBeVisible();
  // The export toast sits over the mobile bottom nav for five seconds. Let it
  // clear rather than racing it for the next tap.
  await expect(page.locator(".toast")).toBeHidden({ timeout: 8000 });
  await nav("Invoices");
  await page.getByRole("button", { name: "Blank invoice" }).click();
  await expect(dialog.locator(".paper-table tbody tr")).toHaveCount(14);
  await expect(dialog.locator(".paper-bank")).toContainText("000012340000");
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await nav("Expenses");
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  await dialog.getByLabel("Description", { exact: true }).fill("Test delivery");
  await dialog.getByLabel("Amount (MUR)").fill("150");
  await dialog.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByText("Test delivery", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
test("search, blank invoice, void and demo reset", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await page
    .locator(
      testInfo.project.name === "mobile" ? ".bottom-nav" : ".sidebar nav",
    )
    .getByRole("button", { name: /Invoices/ })
    .click();
  await page.getByLabel("Search invoices").fill("nothing-matches");
  // Filtering to nothing is not the same as having no invoices, and the empty
  // state now says which one it is.
  await expect(
    page.getByRole("heading", { name: "No invoices match these filters" }),
  ).toBeVisible();
  await page.getByLabel("Search invoices").fill("OP-1003");
  await page.getByRole("button", { name: "View OP-1003" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Void", exact: true })
    .click();
  // Voiding now confirms in an Opervia dialog rather than a native confirm().
  const confirmVoid = page.getByRole("dialog", { name: /^Void OP-1003\?$/ });
  await expect(confirmVoid).toBeVisible();
  await confirmVoid.getByRole("button", { name: "Void invoice" }).click();
  await expect(page.locator(".print-toolbar .badge")).toHaveText("Void");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page
    .locator(".demo-banner")
    .getByRole("button", { name: "Exit demo", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Explore the demo" }),
  ).toBeVisible();
});

test("a customer with no invoices can be deleted; one with invoices cannot", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  const nav = async (name: string) =>
    page
      .locator(
        testInfo.project.name === "mobile" ? ".bottom-nav" : ".sidebar nav",
      )
      .getByRole("button", { name: new RegExp(`^${name}`) })
      .click();

  await nav("Customers");

  // A demo customer that already has invoices is protected.
  await page.getByRole("button", { name: /Sample Restaurant/ }).click();
  const existing = page.getByRole("dialog", { name: "Customer details" });
  await expect(existing.getByText(/stay on record/)).toBeVisible();
  await expect(
    existing.getByRole("button", { name: "Delete customer" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Close dialog" }).click();

  // A newly added customer has no invoices, so it can be deleted.
  await page.getByRole("button", { name: "Add customer" }).click();
  await page.getByLabel("Customer name").fill("Temporary Trader");
  await page.getByRole("button", { name: "Save customer" }).click();
  await expect(page.getByText("Temporary Trader")).toBeVisible();

  await page.getByRole("button", { name: /Temporary Trader/ }).click();
  await page.getByRole("button", { name: "Delete customer" }).click();

  const confirm = page.getByRole("dialog", { name: "Delete this customer?" });
  const remove = confirm.getByRole("button", { name: "Delete customer" });
  // The action stays locked until the name is typed exactly.
  await expect(remove).toBeDisabled();
  await confirm.getByRole("textbox").fill("Temporary");
  await expect(remove).toBeDisabled();
  await confirm.getByRole("textbox").fill("Temporary Trader");
  await expect(remove).toBeEnabled();
  await remove.click();

  await expect(page.getByText("Temporary Trader")).toHaveCount(0);
});

test("the theme can be switched and survives a reload", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();

  // A layout wider than the viewport makes Chromium scale the whole page down,
  // which silently breaks hit-testing on fixed elements like the bottom bar.
  const fits = async () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
  expect(await fits()).toBe(true);

  const theme = () =>
    page.evaluate(() => document.documentElement.dataset.theme);
  expect(await theme()).toBe("light");

  // On mobile the switch lives in Settings; the topbar has no room for it.
  if (testInfo.project.name === "mobile")
    await page.getByRole("button", { name: "Settings" }).click();
  else
    await page
      .locator(".sidebar nav")
      .getByRole("button", { name: /Settings/ })
      .click();

  await page
    .locator(".appearance-card")
    .getByRole("radio", { name: "Dark" })
    .click();
  expect(await theme()).toBe("dark");

  // The invoice sheet is a document: it stays on white paper in every theme.
  if (testInfo.project.name === "mobile")
    await page
      .locator(".bottom-nav")
      .getByRole("button", { name: /Overview/ })
      .click();
  else
    await page
      .locator(".sidebar nav")
      .getByRole("button", { name: /Overview/ })
      .click();
  await page.getByRole("button", { name: "Blank invoice" }).click();
  const paper = await page.evaluate(() => {
    const el = document.querySelector(".invoice-paper");
    return getComputedStyle(el).backgroundColor;
  });
  expect(paper).toBe("rgb(255, 255, 255)");
  await page.getByRole("button", { name: "Close dialog" }).click();

  await page.reload();
  // Applied before first paint by theme-boot.js, so there is no light flash.
  expect(await theme()).toBe("dark");
  expect(await fits()).toBe(true);
});

test("a business logo can be uploaded and reaches the invoice", async ({
  page,
}, testInfo) => {
  // The app's CSP is `img-src 'self' data:`. Reading the chosen file as a blob:
  // URL is silently blocked, so this asserts the whole path, not just the state.
  const blocked: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to load/i.test(m.text()))
      blocked.push(m.text());
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  if (testInfo.project.name === "mobile")
    await page.getByRole("button", { name: "Settings" }).click();
  else
    await page
      .locator(".sidebar nav")
      .getByRole("button", { name: /Settings/ })
      .click();

  await page
    .locator(".logo-choose input[type=file]")
    .setInputFiles("tests/e2e/fixtures/logo.png");

  const preview = page.locator(".logo-preview img");
  await expect(preview).toBeVisible();
  await expect(page.locator(".logo-error")).toHaveCount(0);
  expect(blocked).toEqual([]);
  // Stored as a data URI, which is what the CSP allows and what gets saved.
  expect(await preview.getAttribute("src")).toMatch(/^data:image\//);

  await page.getByRole("button", { name: "Save details" }).click();
  if (testInfo.project.name === "mobile")
    await page
      .locator(".bottom-nav")
      .getByRole("button", { name: /Overview/ })
      .click();
  else
    await page
      .locator(".sidebar nav")
      .getByRole("button", { name: /Overview/ })
      .click();

  await page.getByRole("button", { name: "Blank invoice" }).click();
  await expect(page.locator(".paper-logo")).toBeVisible();
  expect(blocked).toEqual([]);
});

test("an expense can be corrected or removed, and every action confirms", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  const nav = (name: string) =>
    page
      .locator(
        testInfo.project.name === "mobile" ? ".bottom-nav" : ".sidebar nav",
      )
      .getByRole("button", { name: new RegExp(name) })
      .click();
  await nav("Expenses");

  // Exporting used to be silent, which looks like nothing happened.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  await download;
  await expect(page.locator(".toast")).toContainText("opervia-expenses.csv");

  // An expense is a note to self, so correcting a typo is allowed.
  await page.getByRole("button", { name: /Edit Delivery fuel/ }).click();
  const dialog = page.getByRole("dialog", { name: "Edit this expense" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Amount (MUR)").fill("777");
  // The optional second line: kept on the record, shown under the label, and
  // searchable alongside it.
  await dialog
    .getByLabel("Additional details (optional)")
    .fill("Paid at the Vacoas station, receipt 4417");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".toast")).toContainText("Expense updated");
  await expect(page.locator(".data-table tbody")).toContainText("Rs 777.00");
  await expect(page.locator(".row-note")).toContainText("receipt 4417");
  await page.getByLabel("Search expenses").fill("4417");
  await expect(page.locator(".data-table tbody tr")).toHaveCount(1);
  await page.getByLabel("Search expenses").fill("");

  // Deleting names the record, the amount and the date before it commits.
  await page.getByRole("button", { name: /Edit Delivery fuel/ }).click();
  await page.getByRole("button", { name: "Delete expense" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete this expense?" });
  await expect(confirm).toContainText("Delivery fuel");
  await expect(confirm).toContainText("Rs 777.00");
  await confirm.getByRole("button", { name: "Delete expense" }).click();
  await expect(page.locator(".toast")).toContainText("Expense deleted");
  await expect(
    page.getByRole("heading", { name: "Nothing spent, nothing missed" }),
  ).toBeVisible();
});

test("an invoiced customer cannot be deleted, and is told why", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await page
    .locator(
      testInfo.project.name === "mobile" ? ".bottom-nav" : ".sidebar nav",
    )
    .getByRole("button", { name: /Customers/ })
    .click();

  // The invoices table has a foreign key to customers with no ON DELETE, so the
  // database refuses to orphan financial history. The UI explains rather than
  // offering an action that would fail.
  await page.getByRole("button", { name: /Sample Restaurant/ }).click();
  const dialog = page.getByRole("dialog", { name: "Customer details" });
  await expect(dialog.getByText(/stay on record/)).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Delete customer" }),
  ).toHaveCount(0);
});

test("filters narrow the list and report the real total", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await page
    .locator(
      testInfo.project.name === "mobile" ? ".bottom-nav" : ".sidebar nav",
    )
    .getByRole("button", { name: /Invoices/ })
    .click();

  const rows = page.locator(".invoice-list-table tbody tr");
  await expect(rows).toHaveCount(3);

  // Status comes from the server's derived value, not a client guess.
  await page.getByRole("button", { name: "Overdue", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Overdue");

  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(rows).toHaveCount(3);

  // Customer filter.
  if (testInfo.project.name === "mobile")
    await page.getByRole("button", { name: /^Filters/ }).click();
  await page
    .getByLabel("Customer", { exact: true })
    .selectOption({ label: "Coastal Kitchen" });
  await expect(rows).toHaveCount(1);

  // A date range that excludes everything shows the filtered empty state,
  // which is a different message from having no invoices at all.
  // Exact: "To" also appears inside a customer option ("Coastal Kitchen").
  await page.getByLabel("From", { exact: true }).fill("2020-01-01");
  await page.getByLabel("To", { exact: true }).fill("2020-01-31");
  await expect(
    page.getByRole("heading", { name: "No invoices match these filters" }),
  ).toBeVisible();

  // One control clears every filter and restores the full list.
  await page.getByRole("button", { name: /Clear \d+ filters/ }).click();
  await expect(rows).toHaveCount(3);
});

test("expenses filter by category and report the filtered sum", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await page
    .locator(
      testInfo.project.name === "mobile" ? ".bottom-nav" : ".sidebar nav",
    )
    .getByRole("button", { name: /Expenses/ })
    .click();

  const rows = page.locator(".data-table tbody tr");
  await expect(rows).toHaveCount(1);

  // A category with no records shows the filtered empty state.
  if (testInfo.project.name === "mobile")
    await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByLabel("Category").selectOption("Rent");
  await expect(
    page.getByRole("heading", { name: "No expenses match these filters" }),
  ).toBeVisible();

  // The heading reports the sum of what matched, not of everything.
  await page.getByLabel("Category").selectOption("Transport");
  await expect(rows).toHaveCount(1);
  await expect(page.locator(".panel-heading")).toContainText(
    "Matching these filters",
  );
});

test("an unpaid invoice can be corrected, printed in mono, and deleted", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  const openDemo = async () => {
    await page.getByRole("button", { name: "Explore the demo" }).click();
    await page
      .locator(
        testInfo.project.name === "mobile" ? ".bottom-nav" : ".sidebar nav",
      )
      .getByRole("button", { name: /Invoices/ })
      .click();
  };
  const open = async (number: string) => {
    await page.getByLabel("Search invoices").fill(number);
    await page.getByRole("button", { name: `View ${number}` }).click();
  };
  await openDemo();
  const dialog = page.getByRole("dialog");

  // OP-1001 carries a deposit, so the record is fixed: void is the only way out.
  await open("OP-1001");
  await expect(
    dialog.getByRole("button", { name: "Edit", exact: true }),
  ).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await page.getByRole("button", { name: "Close dialog" }).click();

  // OP-1003 has had nothing paid against it, so it is still correctable.
  await open("OP-1003");
  await expect(dialog.locator(".paper-grand")).toContainText("1,740.00");
  await dialog.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Correct OP-1003" }),
  ).toBeVisible();
  await dialog.getByLabel("Item 1 quantity").fill("10");
  await dialog.getByRole("button", { name: "Save changes" }).click();

  // Back to the invoice: same number, same place in the ledger, new figures.
  await expect(dialog.locator(".print-toolbar .badge")).toBeVisible();
  await expect(dialog.locator(".paper-grand")).toContainText("1,450.00");
  await expect(dialog.locator(".paper-title")).toContainText("OP-1003");

  // Ink: the same sheet without the brand greens, remembered across sessions.
  const ink = dialog.getByRole("button", { name: "Black & white" });
  await expect(dialog.locator(".invoice-paper.mono-paper")).toHaveCount(0);
  await expect(ink).toHaveAttribute("aria-pressed", "false");
  await ink.click();
  await expect(ink).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.locator(".invoice-paper.mono-paper")).toHaveCount(1);
  await page.reload();
  await openDemo();
  await open("OP-1003");
  await expect(dialog.locator(".invoice-paper.mono-paper")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Black & white" }).click();
  await expect(dialog.locator(".invoice-paper.mono-paper")).toHaveCount(0);

  // Deleting takes it off the ledger entirely, and asks for the number first.
  await dialog.getByRole("button", { name: "Delete" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete OP-1003?" });
  const remove = confirm.getByRole("button", { name: "Delete invoice" });
  await expect(remove).toBeDisabled();
  await confirm.getByRole("textbox").fill("OP-1003");
  await expect(remove).toBeEnabled();
  await remove.click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("Search invoices").fill("OP-1003");
  await expect(page.getByRole("button", { name: "View OP-1003" })).toHaveCount(
    0,
  );
});
