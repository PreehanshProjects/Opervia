import { MessageCircle, Phone, UserPen } from "lucide-react";
import Empty from "../components/Empty";
import {
  money,
  roundMoney,
  today,
  type Customer,
  type InvoiceRow,
} from "../domain";

export type LateCustomer = {
  customer: Customer;
  invoices: {
    id: string;
    number: string;
    balance: number;
    due: string;
    days: number;
  }[];
  total: number;
  /** Days past due of the oldest unpaid invoice. */
  oldest: number;
};

const AGES = [
  { label: "1–30 days", from: 1, to: 30 },
  { label: "31–60 days", from: 31, to: 60 },
  { label: "61–90 days", from: 61, to: 90 },
  { label: "Over 90 days", from: 91, to: Infinity },
] as const;

const daysLate = (due: string) =>
  Math.round(
    (Date.parse(`${today()}T12:00:00`) - Date.parse(`${due}T12:00:00`)) /
      86_400_000,
  );

/** Who to chase first: the oldest debt, then the largest. */
export function groupLate(
  invoices: InvoiceRow[],
  customers: Customer[],
): LateCustomer[] {
  const by = new Map<string, LateCustomer>();
  for (const i of invoices) {
    const balance = Number(i.balance_due);
    if (i.voided || balance <= 0) continue;
    const days = daysLate(i.due_date);
    if (days < 1) continue;
    const row =
      by.get(i.customer_id) ??
      by
        .set(i.customer_id, {
          customer: customers.find((c) => c.id === i.customer_id) ?? i.customer,
          invoices: [],
          total: 0,
          oldest: 0,
        })
        .get(i.customer_id)!;
    row.invoices.push({
      id: i.id,
      number: i.number,
      balance,
      due: i.due_date,
      days,
    });
    row.total = roundMoney(row.total + balance);
    row.oldest = Math.max(row.oldest, days);
  }
  for (const row of by.values()) row.invoices.sort((a, b) => b.days - a.days);
  return [...by.values()].sort(
    (a, b) => b.oldest - a.oldest || b.total - a.total,
  );
}

const ageOf = (days: number) => AGES.findIndex((a) => days <= a.to);
const daysText = (days: number) =>
  `${days} ${days === 1 ? "day" : "days"} late`;

/**
 * Who's late: overdue invoices by customer, aged the way a collector reads
 * them, with the reminder one tap away. Balances from before Opervia have no
 * due date, so they are never called late here.
 */
export default function Late({
  rows,
  loading,
  error,
  onRetry,
  openingOwed,
  onOpenAccount,
  onRemind,
  onCall,
  onEditCustomer,
}: {
  rows: LateCustomer[] | null;
  loading: boolean;
  error: string;
  onRetry: () => void;
  openingOwed: number;
  onOpenAccount: (customerId: string) => void;
  onRemind: (row: LateCustomer) => void;
  onCall: (phone: string) => void;
  onEditCustomer: (c: Customer) => void;
}) {
  if (error)
    return (
      <div className="error" role="alert">
        {error}
        <button type="button" className="btn secondary" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  const list = rows ?? [];
  const total = roundMoney(list.reduce((s, r) => s + r.total, 0));
  const invoices = list.flatMap((r) => r.invoices);
  const ages = AGES.map((a) => {
    const inAge = invoices.filter((i) => i.days >= a.from && i.days <= a.to);
    return {
      ...a,
      count: inAge.length,
      amount: roundMoney(inAge.reduce((s, i) => s + i.balance, 0)),
    };
  });
  return (
    <div className={loading && !rows ? "list-loading" : ""} aria-busy={loading}>
      <section className="late-summary" aria-label="Overdue totals">
        <div>
          <span>PAST DUE</span>
          <h2>{money(total)}</h2>
          <p>
            {invoices.length} {invoices.length === 1 ? "invoice" : "invoices"} ·{" "}
            {list.length} {list.length === 1 ? "customer" : "customers"}
          </p>
        </div>
        <dl className="aging">
          {ages.map((a, i) => (
            <div key={a.label} data-age={i} className={a.count ? "has" : ""}>
              <dt>{a.label}</dt>
              <dd>{money(a.amount).replace(/\u00a0/g, " ")}</dd>
              <small>
                {a.count} {a.count === 1 ? "invoice" : "invoices"}
              </small>
            </div>
          ))}
        </dl>
      </section>
      {openingOwed > 0 && (
        <p className="late-note">
          {money(openingOwed)} owed from before Opervia has no due date, so it
          is not counted as late. It is in Balances.
        </p>
      )}
      {rows && !list.length ? (
        <div className="panel">
          <Empty
            title="Nobody is late"
            detail="Every invoice that has reached its due date is paid."
          />
        </div>
      ) : (
        <section
          className="panel late-list"
          aria-label="Customers with overdue invoices"
        >
          {list.map((r) => (
            <article
              key={r.customer.id}
              className="late-row"
              data-age={ageOf(r.oldest)}
            >
              <button
                type="button"
                className="late-open"
                onClick={() => onOpenAccount(r.customer.id)}
              >
                <b>{r.customer.name}</b>
                <small>
                  {r.invoices.length === 1
                    ? `${r.invoices[0].number} · ${daysText(r.oldest)}`
                    : `${r.invoices.length} invoices · oldest ${daysText(r.oldest)}`}
                </small>
              </button>
              <strong className="late-amount">{money(r.total)}</strong>
              <div className="late-actions">
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => onRemind(r)}
                >
                  <MessageCircle size={16} />
                  Remind on WhatsApp
                </button>
                {r.customer.phone.trim() ? (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Call ${r.customer.name}`}
                    onClick={() => onCall(r.customer.phone)}
                  >
                    <Phone size={17} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Add a phone number for ${r.customer.name}`}
                    title="No phone number saved"
                    onClick={() => onEditCustomer(r.customer)}
                  >
                    <UserPen size={17} />
                  </button>
                )}
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
