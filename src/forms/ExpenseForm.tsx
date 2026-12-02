import { useEffect, useRef, useState } from "react";
import { Check, Copy, Plus, Trash2 } from "lucide-react";
import Decimal from "decimal.js";
import NumberField from "../components/NumberField";
import { money, today, type Expense } from "../domain";

const categories = [
  "Supplies",
  "Transport",
  "Stock purchases",
  "Rent",
  "Utilities",
  "Other",
];
const blank = (date = today(), category = "Supplies"): Expense => ({
  id: crypto.randomUUID(),
  date,
  category,
  description: "",
  note: "",
  amount: 0,
});

export default function ExpenseForm({
  expense,
  busy,
  onSave,
  onDelete,
  draft,
  onDraftChange,
  recent = [],
  draftStatus,
}: {
  expense?: Expense;
  busy: boolean;
  onSave: (expenses: Expense[], keepOpen: boolean) => Promise<boolean>;
  onDelete?: () => void;
  draft: Expense[];
  onDraftChange: (expenses: Expense[]) => void;
  recent?: Expense[];
  draftStatus?: string;
}) {
  const [rows, setRows] = useState<Expense[]>(() =>
    expense ? [expense] : draft.length ? draft : [blank()],
  );
  const [saved, setSaved] = useState("");
  const [resumed, setResumed] = useState(!expense && draft.length > 0);
  const [discarding, setDiscarding] = useState(false);
  const lastDraft = useRef(JSON.stringify(draft));
  const [error, setError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const saving = useRef(false);
  const total = rows
    .reduce((sum, row) => sum.plus(row.amount || 0), new Decimal(0))
    .toNumber();
  const suggestions = [
    ...new Map(
      recent.map((row) => [row.description.toLowerCase(), row]),
    ).values(),
  ].slice(0, 6);
  useEffect(() => {
    if (expense) return;
    const next = rows.some((row) => row.description || row.amount || row.note)
      ? rows
      : [];
    const serialised = JSON.stringify(next);
    if (serialised !== lastDraft.current) {
      lastDraft.current = serialised;
      onDraftChange(next);
    }
  }, [rows, expense, onDraftChange]);
  // The draft changed from outside this form (another tab saved or edited it).
  useEffect(() => {
    if (expense) return;
    const serialised = JSON.stringify(draft);
    if (serialised !== lastDraft.current) {
      lastDraft.current = serialised;
      setRows(draft.length ? draft : [blank()]);
    }
  }, [draft, expense]);

  function update(id: string, patch: Partial<Expense>) {
    setSaved("");
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }
  function focusRow(id: string) {
    requestAnimationFrame(() =>
      formRef.current
        ?.querySelector<HTMLInputElement>(`[data-description="${id}"]`)
        ?.focus(),
    );
  }
  function add(source?: Expense) {
    if (rows.length >= 50) return;
    const next = source
      ? { ...source, id: crypto.randomUUID() }
      : blank(rows.at(-1)!.date, rows.at(-1)!.category);
    setRows((current) => [...current, next]);
    focusRow(next.id);
    setSaved("");
  }
  async function save(keepOpen: boolean) {
    if (busy || saving.current) return;
    // The sticky footer can hide the field the browser complains about.
    formRef.current
      ?.querySelector(":invalid:not(form)")
      ?.scrollIntoView({ block: "center" });
    if (!formRef.current?.reportValidity()) return;
    setError("");
    if (rows.some((row) => !row.description.trim())) {
      setError("Give every expense a description before saving.");
      focusRow(rows.find((row) => !row.description.trim())!.id);
      return;
    }
    saving.current = true;
    try {
      const ok = await onSave(
        rows.map((row) => ({
          ...row,
          description: row.description.trim(),
          note: row.note?.trim() ?? "",
        })),
        keepOpen,
      );
      if (ok && keepOpen) {
        setResumed(false);
        const next = blank(rows.at(-1)!.date, rows.at(-1)!.category);
        setSaved(
          `${rows.length === 1 ? "Expense" : `${rows.length} expenses`} saved. Ready for the next one.`,
        );
        setRows([next]);
        focusRow(next.id);
      }
    } finally {
      saving.current = false;
    }
  }
  return (
    <form
      ref={formRef}
      className="form-body expense-form"
      data-dirty={
        !!expense && JSON.stringify(rows[0]) !== JSON.stringify(expense)
      }
      onSubmit={(e) => {
        e.preventDefault();
        void save(false);
      }}
    >
      {!expense && (
        <div className="entry-intro">
          <span className="eyebrow">QUICK EXPENSE ENTRY</span>
          <h3>A few receipts? One save.</h3>
          <p>
            Add as many as you need. New entries keep the last date and
            category.
          </p>
        </div>
      )}
      {saved && (
        <p className="success" role="status">
          {saved}
        </p>
      )}
      {resumed && (
        <p className="draft-note" role="status">
          Your unfinished entries are ready to continue.
        </p>
      )}
      {resumed &&
        (discarding ? (
          <div
            className="draft-discard"
            role="group"
            aria-label="Discard unfinished expenses"
          >
            <p>Discard these unfinished entries?</p>
            <button
              type="button"
              className="btn secondary"
              onClick={() => setDiscarding(false)}
            >
              Keep draft
            </button>
            <button
              type="button"
              className="btn danger"
              disabled={busy}
              onClick={() => {
                setRows([blank()]);
                setResumed(false);
                setDiscarding(false);
              }}
            >
              Discard entries
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => setDiscarding(true)}
          >
            Discard draft
          </button>
        ))}
      {!expense && draftStatus && (
        <p className="draft-status" role="status">
          {draftStatus}
        </p>
      )}
      {!expense && suggestions.length > 0 && (
        <div className="expense-shortcuts">
          <span>Use a previous expense</span>
          <div className="quick-chips">
            {suggestions.map((previous) => (
              <button
                type="button"
                className="quick-chip"
                key={previous.id}
                disabled={busy || rows.length >= 50}
                onClick={() => {
                  if (
                    rows.length === 1 &&
                    !rows[0].description &&
                    !rows[0].amount
                  ) {
                    update(rows[0].id, {
                      description: previous.description,
                      category: previous.category,
                      amount: previous.amount,
                    });
                    focusRow(rows[0].id);
                  } else
                    add({ ...previous, date: rows.at(-1)!.date, note: "" });
                }}
              >
                <Copy size={14} />
                {previous.description}
              </button>
            ))}
          </div>
        </div>
      )}
      <fieldset disabled={busy} className="entry-fields">
        <div className="expense-entries">
          {rows.map((row, index) => (
            <section
              className="expense-entry"
              key={row.id}
              aria-label={`Expense ${index + 1}`}
            >
              {!expense && (
                <div className="entry-heading">
                  <b>
                    <span className="entry-number">{index + 1}</span>Expense{" "}
                    {index + 1}
                  </b>
                  <div className="button-row">
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Duplicate expense ${index + 1}`}
                      disabled={rows.length >= 50}
                      onClick={() => add(row)}
                    >
                      <Copy size={17} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remove expense ${index + 1}`}
                      disabled={rows.length === 1}
                      onClick={() => {
                        setRows(rows.filter((x) => x.id !== row.id));
                        focusRow(rows[Math.max(0, index - 1)].id);
                      }}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </div>
              )}
              <div className="form-grid expense-fields">
                <label className="full">
                  Description
                  <input
                    data-description={row.id}
                    maxLength={500}
                    required
                    placeholder="e.g. Delivery fuel"
                    autoComplete="off"
                    enterKeyHint="next"
                    value={row.description}
                    onChange={(e) =>
                      update(row.id, { description: e.target.value })
                    }
                  />
                </label>
                <label className="expense-amount">
                  Amount (MUR)
                  <NumberField
                    required
                    min="0.01"
                    max="100000000"
                    step="0.01"
                    placeholder="0.00"
                    blankZero
                    value={row.amount}
                    onValue={(amount) => update(row.id, { amount })}
                  />
                </label>
                <label>
                  Category
                  <select
                    value={row.category}
                    onChange={(e) =>
                      update(row.id, { category: e.target.value })
                    }
                  >
                    {categories.map((category) => (
                      <option key={category}>{category}</option>
                    ))}
                  </select>
                </label>
                <label className="full">
                  Date
                  <input
                    type="date"
                    max={today()}
                    required
                    value={row.date}
                    onChange={(e) => update(row.id, { date: e.target.value })}
                  />
                </label>
              </div>
              <details
                className="optional-fields"
                open={expense ? true : undefined}
              >
                <summary>Additional details (optional)</summary>
                <label>
                  <span className="sr-only">Additional details (optional)</span>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    placeholder="Receipt number, supplier, or anything to remember…"
                    value={row.note ?? ""}
                    onChange={(e) => update(row.id, { note: e.target.value })}
                  />
                </label>
              </details>
            </section>
          ))}
        </div>
        {!expense && (
          <button
            type="button"
            className="btn secondary add-entry"
            disabled={rows.length >= 50}
            onClick={() => add()}
          >
            <Plus size={18} />
            {rows.length >= 50
              ? "50 expenses per batch"
              : "Add another expense"}
          </button>
        )}
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="form-footer expense-footer">
        <div className="entry-summary">
          <span>
            {rows.length === 1 ? "Total" : `${rows.length} expenses · Total`}
          </span>
          <strong>{money(total)}</strong>
        </div>
        <div className="entry-actions">
          {expense && onDelete && (
            <button
              type="button"
              className="text-button danger-text"
              disabled={busy}
              onClick={onDelete}
            >
              <Trash2 size={15} />
              Delete expense
            </button>
          )}
          {!expense && (
            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              onClick={() => void save(true)}
            >
              Save & add more
            </button>
          )}
          <button type="submit" className="btn primary" disabled={busy}>
            {busy
              ? "Saving…"
              : expense
                ? "Save changes"
                : rows.length === 1
                  ? "Save expense"
                  : `Save ${rows.length} expenses`}
            <Check size={16} />
          </button>
        </div>
      </div>
    </form>
  );
}
