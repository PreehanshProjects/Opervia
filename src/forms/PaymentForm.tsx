import { useEffect, useRef, useState } from "react";
import NumberField from "../components/NumberField";
import {
  balance,
  dateLabel,
  money,
  today,
  type Invoice,
  type Payment,
  type CreditNote,
} from "../domain";

export default function PaymentForm({
  invoice,
  payments,
  credits = [],
  busy,
  onSave,
}: {
  invoice: Invoice;
  payments: Payment[];
  /** Credit notes against the invoice: they reduce what can be paid. */
  credits?: CreditNote[];
  busy: boolean;
  onSave: (p: Payment) => Promise<void>;
}) {
  const [form, setForm] = useState<Payment>({
    id: crypto.randomUUID(),
    invoice_id: invoice.id,
    date: today(),
    amount: balance(invoice, payments, credits),
    method: "Cash",
    reference: "",
  });
  const amountRef = useRef<HTMLInputElement>(null);
  const [dirty, setDirty] = useState(false);
  // The form is revealed by a toggle elsewhere; move focus to the field that matters.
  useEffect(() => {
    amountRef.current?.focus();
    amountRef.current?.select();
  }, []);
  return (
    <form
      id="payment-form"
      className="payment-form"
      data-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        void onSave(form);
      }}
    >
      <div className="form-grid three">
        <p className="payment-context full">
          Outstanding balance:{" "}
          <b>{money(balance(invoice, payments, credits))}</b>. Enter the amount
          received below.
        </p>
        <label>
          Amount (MUR)
          <NumberField
            ref={amountRef}
            required
            min="0.01"
            max={balance(invoice, payments, credits)}
            step="0.01"
            value={form.amount}
            onValue={(n) => setForm({ ...form, amount: n })}
          />
        </label>
        <label>
          Payment date
          <input
            type="date"
            required
            min={invoice.date}
            max={today()}
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
          />
        </label>
        <label>
          Method
          <select
            value={form.method}
            onChange={(e) => setForm({ ...form, method: e.target.value })}
          >
            {["Cash", "Bank transfer", "Card", "Cheque", "Other"].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          Reference
          <input
            maxLength={200}
            placeholder="Optional"
            value={form.reference}
            onChange={(e) => setForm({ ...form, reference: e.target.value })}
          />
        </label>
      </div>
      <button className="btn primary" disabled={busy}>
        {busy ? "Saving…" : "Save payment"}
      </button>
    </form>
  );
}
