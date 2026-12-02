import {
  ArrowLeftRight,
  BookOpen,
  FileText,
  LayoutDashboard,
  Settings,
  Users,
  Wallet,
} from "lucide-react";

export type Page =
  | "Overview"
  | "Invoices"
  | "Transactions"
  | "Ledger"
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

export const nav = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Invoices", icon: FileText },
  { name: "Transactions", icon: ArrowLeftRight },
  { name: "Ledger", icon: BookOpen },
  { name: "Customers", icon: Users },
  { name: "Expenses", icon: Wallet },
  { name: "Settings", icon: Settings },
] as const;

// A bottom bar tops out at five destinations before it stops being scannable.
// The customer ledger is available from Transactions; Settings stays in the topbar.
export const mobileNav = nav.filter(
  (n) => n.name !== "Settings" && n.name !== "Ledger",
);

export const pageLabel = (page: Page) =>
  page === "Ledger" ? "Customer balances" : page;
