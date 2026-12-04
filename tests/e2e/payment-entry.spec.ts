import { test, expect, type Page } from "@playwright/test";
import { makeDemo } from "../../src/demo";
import { goTo } from "./nav";
import {
  queryInvoices,
  queryExpenses,
  queryLedger,
  summarise,
  summarisePeriod,
} from "../../src/domain";

const owner = "11111111-1111-4111-8111-111111111111";

/** Exercise the signed-in paths without reading or writing a real account. */
async function workspace(page: Page) {
  const data = makeDemo();
  let failExpense = false;
  let failPayments = false;
  let paymentsDelay = 0;
  // Mocked requests never touch the network, so going offline is mocked too.
  let offline = false;
  const user = {
    id: owner,
    aud: "authenticated",
    role: "authenticated",
    email: "ux@example.test",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  };
  await page.route("**/auth/v1/**", async (route) => {
    if (offline) return route.abort("internetdisconnected");
    await route.fulfill({ json: user });
  });
  await page.route("**/rest/v1/**", async (route) => {
    if (offline) return route.abort("internetdisconnected");
    const url = new URL(route.request().url());
    const path = url.pathname.split("/").at(-1);
    const payload = route.request().postDataJSON();
    const q = payload?.payload ?? {};
    let response: unknown = [];
    if (path === "workspace_summary") response = summarise(data);
    else if (path === "customer_balances") response = {};
    else if (path === "list_invoices") response = queryInvoices(data, q);
    else if (path === "list_expenses") response = queryExpenses(data, q);
    else if (path === "list_ledger") response = queryLedger(data, q);
    else if (path === "period_summary")
      response = summarisePeriod(data, q.from, q.to);
    else if (path === "credit_notes") response = [];
    else if (path === "record_payment") {
      data.payments = [...data.payments.filter((p) => p.id !== q.id), q];
      response = null;
    } else if (path === "business_profiles")
      response = [{ owner_id: owner, details: data.business }];
    else if (path === "customers") response = data.customers;
    else if (path === "opening_balances") response = data.openings;
    else if (path === "payments") {
      if (paymentsDelay) await new Promise((r) => setTimeout(r, paymentsDelay));
      if (failPayments)
        return route.fulfill({
          status: 400,
          json: { message: "Payment history is unavailable" },
        });
      response = data.payments.filter((p) =>
        ["id", "invoice_id", "customer_id"].every(
          (key) =>
            !url.searchParams.has(key) ||
            url.searchParams.get(key) === `eq.${p[key as keyof typeof p]}`,
        ),
      );
      if (url.searchParams.has("id")) response = (response as unknown[])[0];
    } else if (path === "invoices")
      response = data.invoices.find(
        (i) => `eq.${i.id}` === url.searchParams.get("id"),
      );
    else if (path === "expenses") {
      if (route.request().method() === "POST") {
        if (failExpense)
          return route.fulfill({
            status: 400,
            json: { message: "Test connection interrupted" },
          });
        const ignore = /ignore-duplicates/.test(
          route.request().headers()["prefer"] ?? "",
        );
        data.expenses = ignore
          ? [
              ...data.expenses,
              ...payload.filter(
                (n: { id: string }) =>
                  !data.expenses.some((e) => e.id === n.id),
              ),
            ]
          : [
              ...data.expenses.filter(
                (e) => !payload.some((n: { id: string }) => n.id === e.id),
              ),
              ...payload,
            ];
        response = null;
      } else
        response = data.expenses.find(
          (e) => `eq.${e.id}` === url.searchParams.get("id"),
        );
    } else throw new Error(`Unexpected mocked request: ${path}`);
    if (Array.isArray(response) && url.searchParams.has("offset")) {
      const offset = Number(url.searchParams.get("offset"));
      response = response.slice(
        offset,
        offset + Number(url.searchParams.get("limit") ?? 500),
      );
    }
    await route.fulfill({ json: response });
  });
  await page.goto("/");
  await page.evaluate(
    async ({ user }) => {
      // @ts-expect-error Vite serves the source module in browser tests.
      const { supabase } = await import("/src/api.ts");
      const token = `${btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${btoa(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 }))}.test`;
      const { error } = await supabase.auth.setSession({
        access_token: token,
        refresh_token: "test-refresh-token",
      });
      if (error) throw error;
    },
    { user },
  );
  await expect(
    page.getByRole("heading", { name: "A clearer picture." }),
  ).toBeVisible();
  return {
    data,
    failExpense: (value: boolean) => {
      failExpense = value;
    },
    failPayments: (value: boolean) => {
      failPayments = value;
    },
    delayPayments: (value: number) => {
      paymentsDelay = value;
    },
    setOffline: async (value: boolean) => {
      offline = value;
      await page.context().setOffline(value);
    },
  };
}

const transactions = (page: Page) => goTo(page, "Transactions");

test("receive payment uses live payment history, settles the correct balance, and opens from transactions", async ({
  page,
}, info) => {
  const mock = await workspace(page);
  await transactions(page);
  const rows = page.locator(".transactions-table tbody tr");
  await expect(rows).toHaveCount(3);
  await page.screenshot({
    path: `test-results/${info.project.name}-compact-transactions.png`,
  });
  if (info.project.name === "mobile") {
    const first = await rows.first().boundingBox();
    expect(first!.y).toBeLessThan(650);
  }
  await page
    .getByRole("button", { name: "Receive payment", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Receive payment",
    exact: true,
  });
  await expect(
    dialog.locator(".receive-invoice", { hasText: "OP-1002" }),
  ).toBeDisabled();
  mock.failPayments(true);
  await dialog.locator(".receive-invoice", { hasText: "OP-1001" }).click();
  await expect(
    dialog.getByText("Payment history is unavailable"),
  ).toBeVisible();
  await expect(dialog.getByLabel("Amount (MUR)")).toHaveCount(0);
  mock.failPayments(false);
  await dialog.getByRole("button", { name: "Retry payment history" }).click();
  await expect(dialog.getByLabel("Amount (MUR)")).toHaveValue("865");
  await dialog
    .getByLabel("Reference", { exact: true })
    .fill("Final settlement");
  await page.screenshot({
    path: `test-results/${info.project.name}-receive-payment.png`,
  });
  if (info.project.name === "mobile") {
    await page.setViewportSize({ width: 390, height: 420 });
    await dialog.getByLabel("Amount (MUR)").focus();
    await expect(
      dialog.getByRole("button", { name: "Save payment" }),
    ).toBeInViewport();
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await dialog.getByRole("button", { name: "Save payment" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(rows).toHaveCount(4);
  await rows.last().getByRole("button").click();
  const invoice = page.getByRole("dialog");
  await expect(invoice.locator(".print-toolbar .badge")).toHaveText("Paid");
  await expect(invoice.locator(".payment-history")).toContainText(
    "Final settlement",
  );
  await expect(
    invoice.getByRole("button", { name: "Record payment", exact: true }),
  ).toHaveCount(0);
  await invoice.getByRole("button", { name: "Close dialog" }).click();
  await rows.filter({ hasText: "Delivery fuel" }).getByRole("button").click();
  await expect(page.getByLabel("Description", { exact: true })).toHaveValue(
    "Delivery fuel",
  );
});

test("expense draft survives reload and sign-out, stays account scoped, and clears only after a successful save", async ({
  page,
}) => {
  const mock = await workspace(page);
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Description", { exact: true })
    .fill("Recovered receipt");
  await dialog.getByLabel("Amount (MUR)").fill("123.45");
  await expect(dialog.locator(".draft-status")).toContainText(
    "Draft saved on this device",
  );
  const key = `opervia.expenses.v1.${owner}`;
  const original = await page.evaluate((key) => localStorage.getItem(key), key);
  expect(original).toContain("Recovered receipt");
  await page.reload();
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Description", { exact: true })).toHaveValue(
    "Recovered receipt",
  );
  mock.failExpense(true);
  await dialog
    .getByRole("button", { name: "Save expense", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Test connection interrupted",
  );
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(
    original,
  );
  mock.failExpense(false);
  await dialog
    .getByRole("button", { name: "Save expense", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), key))
    .toBeNull();
  // Keep a second draft across a real sign-out, then verify demo never sees it.
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  await dialog.getByLabel("Description", { exact: true }).fill("Private draft");
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await page
    .locator(
      (page.viewportSize()?.width ?? 1280) <= 760 ? ".topbar" : ".sidebar",
    )
    .getByRole("button", { name: "Sign out", exact: true })
    .click();
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  await expect(dialog.getByLabel("Description", { exact: true })).toHaveValue(
    "",
  );
  expect(
    await page.evaluate((key) => localStorage.getItem(key), key),
  ).toContain("Private draft");
});

test("closing a transaction during a slow lookup does not reopen it", async ({
  page,
}) => {
  const mock = await workspace(page);
  await transactions(page);
  mock.delayPayments(800);
  // Wait for the slow lookup itself, not a fixed time, so a slow runner cannot
  // assert before the response lands and pass without testing anything.
  const lookup = page.waitForResponse((r) =>
    new URL(r.url()).pathname.endsWith("/rest/v1/payments"),
  );
  await page
    .locator(".transactions-table tbody tr")
    .first()
    .getByRole("button")
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close dialog" })
    .click();
  await lookup;
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50))),
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("saving a stale draft never overwrites an expense already on the server", async ({
  page,
}) => {
  const mock = await workspace(page);
  const existing = {
    ...mock.data.expenses[0],
    id: "22222222-2222-4222-8222-222222222222",
  };
  mock.data.expenses.push(existing);
  // As if a save committed but its response was lost, and the expense was
  // edited afterwards: the draft still holds the old row under the same id.
  await page.evaluate(
    ({ key, row }) => localStorage.setItem(key, JSON.stringify([row])),
    {
      key: `opervia.expenses.v1.${owner}`,
      row: { ...existing, description: "Stale copy", amount: 1 },
    },
  );
  await page.reload();
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Description", { exact: true })).toHaveValue(
    "Stale copy",
  );
  await dialog
    .getByRole("button", { name: "Save expense", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  const saved = mock.data.expenses.filter((e) => e.id === existing.id);
  expect(saved).toHaveLength(1);
  expect(saved[0].description).toBe(existing.description);
  expect(saved[0].amount).toBe(existing.amount);
});

test("a save that fails for want of signal goes through by itself when it returns", async ({
  page,
}) => {
  const mock = await workspace(page);
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Description", { exact: true })
    .fill("Offline receipt");
  await dialog.getByLabel("Amount (MUR)").fill("42");
  await mock.setOffline(true);
  await expect(page.locator(".offline-banner")).toBeVisible();
  await dialog
    .getByRole("button", { name: "Save expense", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("No connection");
  await expect(dialog.locator(".waiting-note")).toBeVisible();
  // Nothing reached the server, and nothing typed was lost.
  expect(
    mock.data.expenses.some((e) => e.description === "Offline receipt"),
  ).toBe(false);
  await expect(dialog.getByLabel("Description", { exact: true })).toHaveValue(
    "Offline receipt",
  );
  await mock.setOffline(false);
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("Expense recorded");
  await expect(page.locator(".offline-banner")).toHaveCount(0);
  expect(
    mock.data.expenses.filter((e) => e.description === "Offline receipt"),
  ).toHaveLength(1);
});
