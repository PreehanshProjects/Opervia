import { FileText, House, Settings, Users, Wallet } from "lucide-react";

export type Page =
  | "Overview"
  | "Invoices"
  | "Transactions"
  | "Ledger"
  | "Late"
  | "Customers"
  | "Expenses"
  | "Settings";
export type Modal =
  | "receive"
  | "transaction"
  | "invoice"
  | "customer"
  | "expense"
  | "blank"
  | "statement"
  | null;

/**
 * Four places, the same at every size: home, the invoices, the people who owe,
 * and the money itself. Customer balances and expenses are not destinations of
 * their own; they live inside Customers and Money, reached by a tab there.
 */
export const nav = [
  { name: "Overview", label: "Home", icon: House },
  { name: "Invoices", label: "Invoices", icon: FileText },
  { name: "Customers", label: "Customers", icon: Users },
  { name: "Transactions", label: "Money", icon: Wallet },
  { name: "Settings", label: "Settings", icon: Settings },
] as const;

// Settings is configured once, so on a phone it lives in the topbar.
export const mobileNav = nav.filter((n) => n.name !== "Settings");

/** The destination a page belongs to, for the "you are here" highlight. */
export const section = (page: Page): Page =>
  page === "Ledger" || page === "Late"
    ? "Customers"
    : page === "Expenses"
      ? "Transactions"
      : page;

/** The tabs inside a destination, when it has more than one view. */
export const sectionTabs: Partial<
  Record<Page, readonly { page: Page; label: string }[]>
> = {
  Customers: [
    { page: "Customers", label: "All customers" },
    { page: "Ledger", label: "Balances" },
    { page: "Late", label: "Who's late" },
  ],
  Transactions: [
    { page: "Transactions", label: "Money in & out" },
    { page: "Expenses", label: "Expenses" },
  ],
};

export const pageLabel = (page: Page) =>
  page === "Overview"
    ? "Home"
    : page === "Transactions"
      ? "Money"
      : page === "Ledger"
        ? "Customer balances"
        : page === "Late"
          ? "Who's late"
          : page;
