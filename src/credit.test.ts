import { describe, expect, it } from "vitest";
import {
  balance,
  canDeleteInvoice,
  canEditInvoice,
  monthSpan,
  queryInvoices,
  queryLedger,
  status,
  summarise,
  summarisePeriod,
  type CreditNote,
} from "./domain";
import { makeDemo } from "./demo";

/** The demo must count credit notes exactly as the database does. */
describe("credit notes in memory", () => {
  const withCredit = () => {
    const data = makeDemo();
    const invoice = data.invoices.find((i) => i.number === "OP-1003")!;
    const note: CreditNote = {
      id: "cn-1",
      number: "CN-1001",
      invoice_id: invoice.id,
      customer_id: invoice.customer_id,
      date: invoice.date,
      amount: 240,
      reason: "Returned crate",
    };
    return { data: { ...data, creditNotes: [note] }, invoice, note };
  };

  it("reduces what is owed, everywhere it is counted", () => {
    const { data, invoice } = withCredit();
    expect(balance(invoice, data.payments, data.creditNotes)).toBe(1500);
    const row = queryInvoices(data, { search: "OP-1003" }).rows[0];
    expect(row.balance_due).toBe(1500);
    expect(row.credited).toBe(240);
    const before = summarise(makeDemo()).invoiceOutstanding;
    expect(summarise(data).invoiceOutstanding).toBe(before - 240);
  });

  it("is Credited once a credit note helps settle the invoice", () => {
    const { data, invoice, note } = withCredit();
    const full = [{ ...note, amount: invoice.total }];
    expect(status(invoice, data.payments, full)).toBe("Credited");
    expect(status(invoice, data.payments, [])).not.toBe("Credited");
  });

  it("pins the invoice: no edit, no delete", () => {
    const { data, invoice } = withCredit();
    expect(canEditInvoice(invoice, data.payments, data.creditNotes)).toBe(
      false,
    );
    expect(canDeleteInvoice(invoice, data.payments, data.creditNotes)).toBe(
      false,
    );
  });

  it("is a credit in the account ledger and absent from the cash book", () => {
    const { data } = withCredit();
    const account = queryLedger(data, { limit: 500 }).rows;
    expect(account.find((r) => r.type === "Credit")).toMatchObject({
      label: "CN-1001",
      credit: 240,
    });
    expect(
      queryLedger(data, { mode: "cash", limit: 500 }).rows.some(
        (r) => r.type === "Credit",
      ),
    ).toBe(false);
  });
});

describe("period figures", () => {
  it("finds the first and last day of a month, and the one before", () => {
    expect(monthSpan("2026-12-04")).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(monthSpan("2026-03-31", -1)).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(monthSpan("2026-01-15", -1)).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });
  });

  it("sums only what is dated inside the period", () => {
    const data = makeDemo();
    const all = summarisePeriod(data, "2000-01-01", "2999-12-31");
    expect(all.received).toBe(summarise(data).received);
    expect(all.expenses).toBe(summarise(data).expenses);
    expect(summarisePeriod(data, "2001-01-01", "2001-01-31")).toEqual({
      billed: 0,
      invoices: 0,
      credited: 0,
      received: 0,
      expenses: 0,
    });
  });
});
