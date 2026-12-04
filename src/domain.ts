import Decimal from "decimal.js";

export type Business = {
  name: string;
  /** Data URI of the business logo, shown on the invoice. Empty when unset. */
  logo: string;
  proprietor: string;
  subtitle: string;
  address: string;
  phone: string;
  email: string;
  brn: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  terms: string;
};
export type Customer = {
  id: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  brn: string;
};
export type Item = {
  description: string;
  quantity: number;
  unit: string;
  price: number;
  section: string;
};
export type Invoice = {
  id: string;
  number: string;
  customer_id: string;
  customer: Customer;
  business: Business;
  date: string;
  due_date: string;
  items: Item[];
  notes: string;
  tax_rate: number;
  subtotal: number;
  tax: number;
  total: number;
  voided: boolean;
};
export type Payment = {
  id: string;
  /** Set when the payment settles an invoice. Null when it settles an opening balance. */
  invoice_id: string | null;
  /** Set when the payment settles a customer opening balance. Never both. */
  customer_id?: string | null;
  date: string;
  amount: number;
  method: string;
  reference: string;
};
/** What a customer already owed before Opervia. One dated entry per customer. */
export type OpeningBalance = {
  customer_id: string;
  date: string;
  amount: number;
  note: string;
};
export type Expense = {
  id: string;
  date: string;
  /** The one line that labels this expense everywhere. Required. */
  description: string;
  /** Anything worth remembering about it in six months. Optional, owner's eyes only. */
  note: string;
  category: string;
  amount: number;
};
/**
 * A correction to an invoice that already has money against it. It never edits
 * the invoice: it is its own numbered document that reduces what is still owed,
 * by at most that much, with the reason written down.
 */
export type CreditNote = {
  id: string;
  number: string;
  invoice_id: string;
  customer_id: string;
  date: string;
  amount: number;
  reason: string;
};
export type Data = {
  business: Business;
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  openings: OpeningBalance[];
  /** Demo mode only; signed in, credit notes are fetched per invoice. */
  creditNotes?: CreditNote[];
};
export type InvoiceInput = Pick<
  Invoice,
  "customer_id" | "date" | "due_date" | "items" | "notes" | "tax_rate"
> & { id: string; deposit: number; method: string };
export const defaultBusiness: Business = {
  name: "Your business",
  logo: "",
  proprietor: "",
  subtitle: "",
  address: "",
  phone: "",
  email: "",
  brn: "",
  bankName: "",
  accountName: "",
  accountNumber: "",
  terms:
    "Payment is due within 30 days of the invoice date. Thank you for your business.",
};
export const emptyData = (): Data => ({
  business: { ...defaultBusiness },
  customers: [],
  invoices: [],
  payments: [],
  expenses: [],
  openings: [],
});
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export function plusDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export const money = (value: number) =>
  new Intl.NumberFormat("en-MU", {
    style: "currency",
    currency: "MUR",
    minimumFractionDigits: 2,
  }).format(value);
export const dateLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
export const roundMoney = (n: Decimal.Value) =>
  new Decimal(n).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
export const lineTotal = (item: Item) =>
  roundMoney(new Decimal(item.quantity || 0).times(item.price || 0));
export function totals(items: Item[], rate = 0) {
  const subtotal = roundMoney(
    items.reduce((sum, item) => sum.plus(lineTotal(item)), new Decimal(0)),
  );
  const tax = roundMoney(new Decimal(subtotal).times(rate || 0).div(100));
  return { subtotal, tax, total: roundMoney(new Decimal(subtotal).plus(tax)) };
}
export const paid = (invoice: Invoice, payments: Payment[]) =>
  roundMoney(
    payments
      .filter((p) => p.invoice_id === invoice.id)
      .reduce((sum, p) => sum.plus(p.amount), new Decimal(0)),
  );
export const credited = (invoice: Invoice, credits: CreditNote[] = []) =>
  roundMoney(
    credits
      .filter((c) => c.invoice_id === invoice.id)
      .reduce((sum, c) => sum.plus(c.amount), new Decimal(0)),
  );
/** What is still owed: the total, less payments, less credit notes. */
export const balance = (
  invoice: Invoice,
  payments: Payment[],
  credits: CreditNote[] = [],
) =>
  invoice.voided
    ? 0
    : roundMoney(
        new Decimal(invoice.total)
          .minus(paid(invoice, payments))
          .minus(credited(invoice, credits)),
      );
export function status(
  invoice: Invoice,
  payments: Payment[],
  credits: CreditNote[] = [],
) {
  if (invoice.voided) return "Void";
  if (balance(invoice, payments, credits) <= 0)
    return credited(invoice, credits) > 0 ? "Credited" : "Paid";
  if (invoice.due_date < today()) return "Overdue";
  if (paid(invoice, payments) + credited(invoice, credits) > 0)
    return "Partial";
  return "Unpaid";
}
/**
 * An invoice is only fixed once money has moved against it. Until then nothing
 * has been settled, so the owner may correct the document — the same sheet,
 * rewritten, keeping its number. A voided invoice is closed and stays closed.
 */
export const canEditInvoice = (
  invoice: Invoice,
  payments: Payment[],
  credits: CreditNote[] = [],
) =>
  !invoice.voided &&
  paid(invoice, payments) === 0 &&
  credited(invoice, credits) === 0;
/**
 * Removing an invoice altogether. Allowed on the same condition — no payments —
 * which covers one just created in error and every voided one, since voiding
 * already requires that nothing was paid. The number is never reused.
 */
export const canDeleteInvoice = (
  invoice: Invoice,
  payments: Payment[],
  credits: CreditNote[] = [],
) => paid(invoice, payments) === 0 && credited(invoice, credits) === 0;
/**
 * A customer who has been invoiced is part of the financial record and cannot be
 * removed — the same principle that lets an invoice be voided but never deleted.
 * One with no invoices is just a contact, and deleting it costs nothing.
 */
export function invoiceCountFor(customerId: string, invoices: Invoice[]) {
  return invoices.filter((i) => i.customer_id === customerId).length;
}
/**
 * Whether the Delete affordance should be offered at all.
 *
 * `invoiceCount` is passed in rather than counted from `data.invoices`, because
 * outside the demo that array is empty by design — loadReference carries no
 * transactions. Counting it here returned zero for every customer, so Delete
 * was offered for all of them and the foreign key did the refusing. The count
 * now comes from the server; public.delete_customer checks again and is the
 * decision that matters.
 */
export function canDeleteCustomer(
  customerId: string,
  data: Data,
  invoiceCount: number,
) {
  return (
    invoiceCount === 0 &&
    !openingFor(customerId, data) &&
    !data.payments.some((p) => p.customer_id === customerId)
  );
}
export function validateInvoice(input: InvoiceInput) {
  if (!input.customer_id) throw new Error("Choose a customer.");
  if (!input.date || !input.due_date || input.due_date < input.date)
    throw new Error("Due date must be on or after the invoice date.");
  if (!input.items.length || input.items.length > 100)
    throw new Error("Add between 1 and 100 invoice items.");
  for (const item of input.items)
    if (
      !item.description.trim() ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0 ||
      item.quantity > 1000000 ||
      !Number.isFinite(item.price) ||
      item.price < 0 ||
      item.price > 100000000 ||
      new Decimal(item.price).decimalPlaces() > 2 ||
      new Decimal(item.quantity).decimalPlaces() > 3
    )
      throw new Error(
        "Each item needs a description, a positive quantity (up to 3 decimals), and a price (up to 2 decimals).",
      );
  if (
    !Number.isFinite(input.tax_rate) ||
    input.tax_rate < 0 ||
    input.tax_rate > 100 ||
    new Decimal(input.tax_rate).decimalPlaces() > 2
  )
    throw new Error("Enter a tax rate between 0 and 100 (up to 2 decimals).");
  if (
    !Number.isFinite(input.deposit) ||
    input.deposit < 0 ||
    input.deposit > totals(input.items, input.tax_rate).total ||
    new Decimal(input.deposit).decimalPlaces() > 2
  )
    throw new Error(
      "Deposit must be between zero and the invoice total (up to 2 decimals).",
    );
  if (totals(input.items, input.tax_rate).total > 10000000000)
    throw new Error("Invoice total cannot exceed MUR 10 billion.");
  if (input.deposit > 0 && input.date > today())
    throw new Error("A deposit cannot be recorded in the future.");
}
export type LedgerRow = {
  id: string;
  date: string;
  label: string;
  detail: string;
  type: "Opening" | "Invoice" | "Payment" | "Credit" | "Expense";
  debit: number;
  credit: number;
  balance: number;
};
/**
 * The two readings of the same book.
 *
 * "account" is the receivables ledger: what each customer already owed, what
 * they were billed, and what they have paid. The balance is what is owed to the
 * business, so a debit raises it.
 *
 * "cash" is the cash book: only money that actually moved. Payments received
 * are credits, expenses are debits, and the balance is net cash movement — not
 * profit. Invoices are absent because an unpaid invoice is not cash.
 */
export type LedgerMode = "account" | "cash";
/** The opening balance recorded for a customer, if any. */
export const openingFor = (customerId: string, data: Data) =>
  data.openings.find((o) => o.customer_id === customerId);
/** Money already received against a customer's opening balance. */
export const openingPaid = (customerId: string, payments: Payment[]) =>
  roundMoney(
    payments
      .filter((p) => !p.invoice_id && p.customer_id === customerId)
      .reduce((sum, p) => sum.plus(p.amount), new Decimal(0)),
  );
/** What is still owed from before Opervia, for one customer. */
export function openingOutstanding(customerId: string, data: Data) {
  const opening = openingFor(customerId, data);
  if (!opening) return 0;
  return roundMoney(
    Decimal.max(
      new Decimal(opening.amount).minus(openingPaid(customerId, data.payments)),
      0,
    ),
  );
}
/** What every customer still owes from before Opervia. */
export const totalOpeningOutstanding = (data: Data) =>
  roundMoney(
    data.openings.reduce(
      (sum, o) => sum.plus(openingOutstanding(o.customer_id, data)),
      new Decimal(0),
    ),
  );
/**
 * Runs the balance down a sorted set of entries.
 *
 * The columns mean the same thing in both modes, but the balance does not: a
 * debit is money owed *to* you in the account ledger and money *gone* in the
 * cash book, so the sign flips. Shared with queryLedger, which has to re-run
 * the balance whenever a date filter cuts the earlier rows away.
 */
const runBalance = (
  rows: Omit<LedgerRow, "balance">[],
  mode: LedgerMode,
): LedgerRow[] => {
  let running = new Decimal(0);
  return rows.map((r) => {
    running =
      mode === "cash"
        ? running.plus(r.credit).minus(r.debit)
        : running.plus(r.debit).minus(r.credit);
    return { ...r, balance: roundMoney(running) };
  });
};
export function ledger(
  data: Data,
  customerId = "",
  mode: LedgerMode = "account",
): LedgerRow[] {
  // Expenses are bought in bulk and sold on to whoever buys them, so they
  // belong to no customer. A cash book narrowed to one customer would keep the
  // credits and silently drop the debits, so the cash book is always the whole
  // business.
  const scope = mode === "cash" ? "" : customerId;
  const invoices = data.invoices.filter(
    (i) => !i.voided && (!scope || i.customer_id === scope),
  );
  const customerName = (id: string) =>
    data.customers.find((c) => c.id === id)?.name ?? "Customer";
  const openings = data.openings.filter(
    (o) => !scope || o.customer_id === scope,
  );
  const rows: Omit<LedgerRow, "balance">[] = [];
  if (mode === "account") {
    // Opening balances are debits that predate every Opervia invoice.
    rows.push(
      ...openings.map((o) => ({
        id: `opening-${o.customer_id}`,
        date: o.date,
        label: "Opening balance",
        detail: o.note
          ? `${customerName(o.customer_id)} · ${o.note}`
          : `${customerName(o.customer_id)} · owed before Opervia`,
        type: "Opening" as const,
        debit: o.amount,
        credit: 0,
      })),
      ...invoices.map((i) => ({
        id: i.id,
        date: i.date,
        label: i.number,
        detail: i.customer.name,
        type: "Invoice" as const,
        debit: i.total,
        credit: 0,
      })),
    );
  }
  // Payments settling an opening balance carry a customer, not an invoice.
  rows.push(
    ...data.payments
      .filter(
        (p) =>
          !p.invoice_id &&
          p.customer_id &&
          openings.some((o) => o.customer_id === p.customer_id),
      )
      .map((p) => ({
        id: p.id,
        date: p.date,
        label: "Payment received",
        detail: `Opening balance · ${p.method}`,
        type: "Payment" as const,
        debit: 0,
        credit: p.amount,
      })),
  );
  rows.push(
    ...data.payments
      .filter((p) => invoices.some((i) => i.id === p.invoice_id))
      .map((p) => ({
        id: p.id,
        date: p.date,
        label: "Payment received",
        detail: `${invoices.find((i) => i.id === p.invoice_id)?.number} · ${p.method}`,
        type: "Payment" as const,
        debit: 0,
        credit: p.amount,
      })),
  );
  // A credit note reduces what is owed, so it is a credit in the account
  // ledger. It is not money, so the cash book never shows one.
  if (mode === "account")
    rows.push(
      ...(data.creditNotes ?? [])
        .filter((c) => invoices.some((i) => i.id === c.invoice_id))
        .map((c) => ({
          id: c.id,
          date: c.date,
          label: c.number,
          detail: `Credit note · ${invoices.find((i) => i.id === c.invoice_id)?.number} · ${c.reason}`,
          type: "Credit" as const,
          debit: 0,
          credit: c.amount,
        })),
    );
  // Expenses are money out of the business, owed to nobody, so they appear in
  // the cash book only — never in a customer's receivables ledger.
  if (mode === "cash") {
    rows.push(
      ...data.expenses.map((e) => ({
        id: e.id,
        date: e.date,
        label: e.category,
        detail: e.note ? `${e.description} · ${e.note}` : e.description,
        type: "Expense" as const,
        debit: e.amount,
        credit: 0,
      })),
    );
  }
  // Same-day ordering is explicit so the running balance never reshuffles:
  // what was already owed, then what was billed, then what was received, then
  // what was spent.
  const rank = {
    Opening: 0,
    Invoice: 1,
    Payment: 2,
    Credit: 2,
    Expense: 3,
  } as const;
  return runBalance(
    rows.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        rank[a.type] - rank[b.type] ||
        a.id.localeCompare(b.id),
    ),
    mode,
  );
}
export function csvCell(value: unknown) {
  let s = String(value ?? "");
  if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
/**
 * Serialises rows to CSV. Pure on purpose: delivering the file is a platform
 * concern (see lib/platform.ts), and this module stays testable in plain Node.
 * The BOM keeps Excel honest about UTF-8.
 */
export function toCsv(rows: unknown[][]) {
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}
export const CSV_MIME = "text/csv;charset=utf-8";

/* ---------------------------------------------------------------------------
 * Queries
 *
 * Demo mode runs entirely in memory, so the same filter, sort and page
 * semantics have to exist twice: here, and in SQL (list_invoices, list_expenses,
 * list_ledger, workspace_summary). These functions are the reference for what
 * those RPCs must do, and are unit tested to match.
 * ------------------------------------------------------------------------- */

export type InvoiceQuery = {
  status?: string;
  customer_id?: string;
  from?: string;
  to?: string;
  search?: string;
  limit?: number;
  offset?: number;
};
export type ExpenseQuery = Omit<InvoiceQuery, "status" | "customer_id"> & {
  category?: string;
};
export type LedgerQuery = {
  customer_id?: string;
  from?: string;
  to?: string;
  /** Matches the entry and its second line: a number, a name, a description. */
  search?: string;
  limit?: number;
  offset?: number;
  /** Defaults to the receivables ledger. See LedgerMode. */
  mode?: LedgerMode;
};
/**
 * A page of the ledger, plus the three figures that describe the whole filtered
 * set. They are totals of everything that matched, never of the rows on screen:
 * a total of page one is wrong in a way that looks right.
 */
export type LedgerPage = Page<LedgerRow> & {
  closing: number;
  debits: number;
  credits: number;
};
export type Page<T> = { rows: T[]; total: number };

const inRange = (date: string, from?: string, to?: string) =>
  (!from || date >= from) && (!to || date <= to);
const slice = <T>(rows: T[], limit = 25, offset = 0): Page<T> => ({
  total: rows.length,
  rows: rows.slice(offset, offset + limit),
});

/**
 * An invoice as a list row. Balance and status are derived, and the server
 * computes them in SQL; the demo path attaches the same two fields so the table
 * renders one shape either way.
 */
export type InvoiceRow = Invoice & {
  balance_due: number;
  derived_status: string;
  /** Total of credit notes against it. */
  credited?: number;
};
export function queryInvoices(
  data: Data,
  q: InvoiceQuery = {},
): Page<InvoiceRow> {
  const needle = (q.search ?? "").trim().toLowerCase();
  const matching = data.invoices
    .filter(
      (i) =>
        (!q.status ||
          q.status === "All" ||
          status(i, data.payments, data.creditNotes) === q.status) &&
        (!q.customer_id || i.customer_id === q.customer_id) &&
        inRange(i.date, q.from, q.to) &&
        (!needle ||
          `${i.number} ${i.customer.name}`.toLowerCase().includes(needle)),
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.number.localeCompare(a.number),
    );
  const page = slice(matching, q.limit, q.offset);
  return {
    total: page.total,
    rows: page.rows.map((i) => ({
      ...i,
      balance_due: balance(i, data.payments, data.creditNotes),
      derived_status: status(i, data.payments, data.creditNotes),
      credited: credited(i, data.creditNotes),
    })),
  };
}

export function queryExpenses(
  data: Data,
  q: ExpenseQuery = {},
): Page<Expense> & { sum: number } {
  const needle = (q.search ?? "").trim().toLowerCase();
  const matching = data.expenses
    .filter(
      (e) =>
        (!q.category || q.category === "All" || e.category === q.category) &&
        inRange(e.date, q.from, q.to) &&
        (!needle ||
          `${e.description} ${e.note ?? ""}`.toLowerCase().includes(needle)),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return {
    ...slice(matching, q.limit, q.offset),
    sum: roundMoney(
      matching.reduce((s, e) => s.plus(e.amount), new Decimal(0)),
    ),
  };
}

/** The ledger, paged. The running balance is computed over the whole set first. */
export function queryLedger(data: Data, q: LedgerQuery = {}): LedgerPage {
  const mode = q.mode ?? "account";
  const needle = (q.search ?? "").trim().toLowerCase();
  const all = ledger(data, q.customer_id ?? "", mode).filter(
    (r) =>
      inRange(r.date, q.from, q.to) &&
      (!needle || `${r.label} ${r.detail}`.toLowerCase().includes(needle)),
  );
  // Re-run the balance when a filter cut the earlier rows away, so the closing
  // figure reflects what the filtered view actually shows.
  const rows = q.from || q.to || needle ? runBalance(all, mode) : all;
  const sum = (pick: (r: LedgerRow) => number) =>
    roundMoney(rows.reduce((s, r) => s.plus(pick(r)), new Decimal(0)));
  return {
    ...slice(rows, q.limit ?? 50, q.offset),
    closing: rows.at(-1)?.balance ?? 0,
    debits: sum((r) => r.debit),
    credits: sum((r) => r.credit),
  };
}

/** Every headline figure, over the whole workspace. Mirrors workspace_summary(). */
export function summarise(data: Data) {
  const live = data.invoices.filter((i) => !i.voided);
  const owed = (i: Invoice) => balance(i, data.payments, data.creditNotes);
  const unpaid = live.filter((i) => owed(i) > 0);
  const overdue = unpaid.filter((i) => i.due_date < today());
  return {
    invoiceOutstanding: roundMoney(
      unpaid.reduce((s, i) => s.plus(owed(i)), new Decimal(0)),
    ),
    openingOutstanding: totalOpeningOutstanding(data),
    unpaidCount: unpaid.length,
    invoiceCount: live.length,
    overdueCount: overdue.length,
    overdueAmount: roundMoney(
      overdue.reduce((s, i) => s.plus(owed(i)), new Decimal(0)),
    ),
    received: roundMoney(
      data.payments.reduce((s, p) => s.plus(p.amount), new Decimal(0)),
    ),
    expenses: roundMoney(
      data.expenses.reduce((s, e) => s.plus(e.amount), new Decimal(0)),
    ),
    expenseCount: data.expenses.length,
    customerCount: data.customers.length,
  };
}
export type Summary = ReturnType<typeof summarise>;

/**
 * What happened between two dates: billed, credited, received and spent.
 * Mirrors period_summary(). Billed counts invoices raised (not void) in the
 * period; received counts every payment dated in it.
 */
export function summarisePeriod(data: Data, from: string, to: string) {
  const within = (date: string) => date >= from && date <= to;
  const raised = data.invoices.filter((i) => !i.voided && within(i.date));
  const sum = (values: number[]) =>
    roundMoney(values.reduce((s, v) => s.plus(v), new Decimal(0)));
  return {
    billed: sum(raised.map((i) => i.total)),
    invoices: raised.length,
    credited: sum(
      (data.creditNotes ?? [])
        .filter((c) => within(c.date))
        .map((c) => c.amount),
    ),
    received: sum(
      data.payments.filter((p) => within(p.date)).map((p) => p.amount),
    ),
    expenses: sum(
      data.expenses.filter((e) => within(e.date)).map((e) => e.amount),
    ),
  };
}
export type PeriodSummary = ReturnType<typeof summarisePeriod>;

/** The first and last day of the calendar month a date falls in. */
export function monthSpan(date: string, offset = 0) {
  const d = new Date(`${date.slice(0, 7)}-01T12:00:00`);
  d.setMonth(d.getMonth() + offset);
  const first = new Date(d);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12);
  const iso = (x: Date) =>
    `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  return { from: iso(first), to: iso(last) };
}
