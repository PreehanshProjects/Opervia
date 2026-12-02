import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function openTransactions(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  const navigation = page.locator(
    (page.viewportSize()?.width ?? 1280) <= 760
      ? ".bottom-nav"
      : ".sidebar nav",
  );
  await navigation
    .getByRole("button", { name: "Transactions", exact: true })
    .click();
}

test("all transactions combines income and expenses with invoice references and correct totals", async ({
  page,
}, info) => {
  await openTransactions(page);
  const table = page.getByRole("table", {
    name: "Income and expense transactions",
  });
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Income");
  await expect(rows.nth(0)).toContainText("OP-1001");
  await expect(rows.nth(0)).toContainText("+Rs 500.00");
  await expect(rows.nth(1)).toContainText("Delivery fuel");
  await expect(rows.nth(1)).toContainText("−Rs 650.00");
  await expect(rows.nth(1).locator("td").last()).toHaveText("−Rs 150.00");
  await expect(rows.nth(2)).toContainText("OP-1002");
  await expect(rows.nth(2).locator("td").last()).toHaveText("Rs 1,050.00");
  await expect(table).not.toContainText("OP-1003"); // Unpaid invoices are not income.
  const totals = page.getByRole("region", { name: "Transaction totals" });
  await expect(totals).toContainText("Rs 1,700.00");
  await expect(totals).toContainText("Rs 650.00");
  await expect(totals).toContainText("Rs 1,050.00");
  await table.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/${info.project.name}-transactions.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("opervia-transactions.csv");
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv).toContain("Income MUR");
  expect(csv).toContain("OP-1001");
  expect(csv).toContain("Delivery fuel");
  expect(csv).not.toContain("OP-1003");
  await page
    .locator(".transactions-actions")
    .getByRole("button", { name: "Customer balances", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Customer balances." }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "View customer" })
    .selectOption({ index: 1 });
  await page
    .locator(info.project.name === "mobile" ? ".bottom-nav" : ".sidebar nav")
    .getByRole("button", { name: "Transactions", exact: true })
    .click();
  await expect(rows).toHaveCount(3); // Customer scoping must never remove business expenses.
  await expect(totals).toContainText("Rs 1,050.00");
});

test("transactions search, date range and newly recorded expenses use the same records", async ({
  page,
}, info) => {
  await openTransactions(page);
  const rows = page.locator(".transactions-table tbody tr");
  await page.getByLabel("Search transactions").fill("OP-1001");
  await expect(rows).toHaveCount(1);
  await expect(
    page.locator(".transaction-stats .stat-card").last(),
  ).toContainText("Rs 500.00");
  await expect(page.locator(".transactions-explanation")).toContainText(
    "starting from zero",
  );
  await page.getByRole("button", { name: "Clear filter", exact: true }).click();
  await expect(rows).toHaveCount(3);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByLabel("From", { exact: true }).fill("2000-01-01");
  await page.getByLabel("To", { exact: true }).fill("2000-01-31");
  await expect(
    page.getByRole("heading", { name: "No transactions match" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear 2 filters" }).click();
  await expect(rows).toHaveCount(3);
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Description", { exact: true })
    .fill("Transaction screen expense");
  await dialog.getByLabel("Amount (MUR)").fill("50");
  await dialog
    .getByRole("button", { name: "Save expense", exact: true })
    .click();
  await expect(rows).toHaveCount(4);
  await expect(rows.last()).toContainText("Transaction screen expense");
  await expect(
    page.locator(".transaction-stats .stat-card").last(),
  ).toContainText("Rs 1,000.00");
});

test("transactions paginate all records without resetting the running balance", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openTransactions(page);
  // Create a batch large enough to cross the ledger's 50-row page boundary.
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Description", { exact: true })
    .fill("Pagination expense");
  await dialog.getByLabel("Amount (MUR)").fill("1");
  for (let i = 1; i < 50; i++)
    await dialog
      .getByRole("button", { name: `Duplicate expense ${i}`, exact: true })
      .click();
  await dialog
    .getByRole("button", { name: "Save 50 expenses", exact: true })
    .click();
  await expect(page.locator(".transactions-table tbody tr")).toHaveCount(50);
  await expect(
    page.locator(".transaction-stats .stat-card").last(),
  ).toContainText("Rs 1,000.00");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator(".transactions-table tbody tr")).toHaveCount(3);
  await expect(
    page.locator(".transactions-table tbody tr").last().locator("td").last(),
  ).toHaveText("Rs 1,000.00");
  await expect(
    page.locator(".transaction-stats .stat-card").last(),
  ).toContainText("Rs 1,000.00");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloadPromise;
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv.split("Pagination expense")).toHaveLength(51);
});
