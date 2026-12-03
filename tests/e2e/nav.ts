import type { Page } from "@playwright/test";

/**
 * Where each screen lives, in one place. The bars carry four destinations;
 * Customer balances sits inside Customers and Expenses inside Money, behind
 * the tab strip at the top of those screens. Settings is in the sidebar on a
 * desktop and in the topbar on a phone.
 */
export type Place =
  | "Overview"
  | "Invoices"
  | "Customers"
  | "Transactions"
  | "Expenses"
  | "Ledger"
  | "Late"
  | "Settings";

export const isPhone = (page: Page) =>
  (page.viewportSize()?.width ?? 1280) <= 760;

export async function goTo(page: Page, place: Place) {
  const bar = page.locator(isPhone(page) ? ".bottom-nav" : ".sidebar nav");
  const destination = (name: string | RegExp) =>
    bar
      .getByRole(
        "button",
        typeof name === "string" ? { name, exact: true } : { name },
      )
      .click();
  const tab = (name: string) =>
    page
      .locator(".section-tabs")
      .getByRole("button", { name, exact: true })
      .click();
  switch (place) {
    case "Overview":
      return destination("Home");
    case "Invoices":
      return destination(/^Invoices/);
    case "Customers":
      return destination("Customers");
    case "Transactions":
      return destination("Money");
    case "Expenses":
      await destination("Money");
      return tab("Expenses");
    case "Ledger":
      await destination("Customers");
      return tab("Balances");
    case "Late":
      await destination("Customers");
      return tab("Who's late");
    case "Settings":
      return isPhone(page)
        ? page
            .locator(".topbar")
            .getByRole("button", { name: "Settings" })
            .click()
        : destination("Settings");
  }
}

/** A customer opens as their account; their details are one tap further. */
export async function editCustomer(page: Page, name: string) {
  await page.locator(".customer-card", { hasText: name }).click();
  await page.getByRole("button", { name: "Edit details", exact: true }).click();
}
