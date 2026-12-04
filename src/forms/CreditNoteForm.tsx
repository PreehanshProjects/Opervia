import { useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import NumberField from "../components/NumberField";
import { money, today, type Invoice } from "../domain";

/**
 * Correcting an invoice that money has already moved against. Nothing on the
 * invoice changes: the correction is its own numbered document, and it can
 * take off at most what is still owed.
 */
export default function CreditNoteForm({
  invoice,
  owed,
  busy,
  onSave,
}: {
  invoice: Invoice;
  owed: number;
  busy: boolean;
  onSave: (note: {
    id: string;
    invoice_id: string;
    date: string;
    amount: number;
    reason: string;
  }) => Promise<boolean>;
}) {
  const [form, setForm] = useState({
    id: crypto.randomUUID(),
    date: today(),
    amount: 0,
    reason: "",
  });
  async function submit(e: FormEvent) {
    e.preventDefault();
    await onSave({
      ...form,
      reason: form.reason.trim(),
      invoice_id: invoice.id,
    });
  }
  return (
    <form
      className="payment-form credit-form"
      id="credit-form"
      onSubmit={(e) => void submit(e)}
    >
      <p className="payment-context">
        Takes an amount off what is still owed (<b>{money(owed)}</b>) and prints
        as its own document. The invoice itself stays as it was issued.
      </p>
      <div className="form-grid three">
        <label>
          Amount to credit (MUR)
          <NumberField
            required
            min="0.01"
            max={owed}
            step="0.01"
            blankZero
            value={form.amount}
            onValue={(amount) => setForm({ ...form, amount })}
          />
        </label>
        <label>
          Date
          <input
            type="date"
            required
            min={invoice.date}
            max={today()}
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
          />
        </label>
        <label className="credit-reason">
          Reason
          <input
            required
            maxLength={500}
            placeholder="e.g. Two crates returned damaged"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
          />
        </label>
      </div>
      <button type="submit" className="btn primary" disabled={busy}>
        {busy ? "Saving…" : "Issue credit note"}
        <Check size={16} />
      </button>
    </form>
  );
}
