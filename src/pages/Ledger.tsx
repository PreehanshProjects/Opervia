import { Printer } from "lucide-react";
import Empty from "../components/Empty";
import OpeningPaymentForm from "../forms/OpeningPaymentForm";
import FilterBar from "../components/FilterBar";
import Pager from "../components/Pager";
import {
  dateLabel,
  money,
  type Customer,
  type LedgerPage,
  type OpeningBalance,
  type Payment,
} from "../domain";

export default function Ledger({
  page,
  loading,
  limit,
  offset,
  setOffset,
  from,
  to,
  setRange,
  search,
  setSearch,
  onPrintStatement,
  customers,
  openingCustomers = [],
  ledgerCustomer,
  setLedgerCustomer,
  opening,
  openingOwed,
  busy,
  onRecordOpeningPayment,
}: {
  /** One page of entries, with every figure spanning the whole filtered set. */
  page: LedgerPage | null;
  loading: boolean;
  limit: number;
  offset: number;
  setOffset: (n: number) => void;
  from: string;
  to: string;
  setRange: (from: string, to: string) => void;
  search: string;
  setSearch: (s: string) => void;
  /** Gathers the customer's whole account itself, then opens the print sheet. */
  onPrintStatement: (c: Customer) => void;
  customers: Customer[];
  /** Customers carrying a balance from before Opervia. */
  openingCustomers?: string[];
  ledgerCustomer: string;
  setLedgerCustomer: (id: string) => void;
  /** Only set when a single customer is selected and they owe from before. */
  opening?: OpeningBalance;
  openingOwed: number;
  busy: boolean;
  onRecordOpeningPayment: (p: Payment) => Promise<boolean>;
}) {
  const filtered = !!(search || from || to);
  const selected = customers.find((c) => c.id === ledgerCustomer);
  return (
    <>
      <div className="ledger-summary">
        <div>
          <span>CUSTOMER BALANCE</span>
          <h2>{money(page?.closing ?? 0)}</h2>
          <p>Invoices and opening balances, less payments</p>
          <dl className="ledger-figures">
            <div>
              <dt>Received</dt>
              <dd className="green">{money(page?.credits ?? 0)}</dd>
            </div>
            <div>
              <dt>Billed</dt>
              <dd>{money(page?.debits ?? 0)}</dd>
            </div>
            <div>
              <dt>{filtered ? "Entries matched" : "Entries"}</dt>
              <dd>{page?.total ?? 0}</dd>
            </div>
          </dl>
        </div>
        <div className="ledger-scope">
          <label>
            View customer
            <select
              value={ledgerCustomer}
              onChange={(e) => setLedgerCustomer(e.target.value)}
            >
              <option value="">All customers</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {/* A statement is one customer's account on paper. There is no such
                document for "all customers", so the action appears with the
                account it would print. */}
          {selected && (
            <button
              type="button"
              className="btn secondary"
              onClick={() => onPrintStatement(selected)}
            >
              <Printer size={15} />
              Print statement
            </button>
          )}
        </div>
      </div>
      {!ledgerCustomer && openingCustomers.length > 0 && (
        <p className="ledger-hint">
          To receive a payment against an opening balance, choose the customer
          under View customer.
        </p>
      )}
      {opening && openingOwed > 0 && (
        // Keyed so switching customer never keeps the previous one's form.
        <OpeningPaymentForm
          key={opening.customer_id}
          customerId={opening.customer_id}
          customerName={
            customers.find((c) => c.id === opening.customer_id)?.name ??
            "This customer"
          }
          owed={openingOwed}
          openingDate={opening.date}
          busy={busy}
          onSave={onRecordOpeningPayment}
        />
      )}
      <section className="panel">
        <FilterBar
          search={search}
          setSearch={setSearch}
          searchLabel="Search customer balances"
          from={from}
          to={to}
          setRange={setRange}
          active={(search ? 1 : 0) + (from ? 1 : 0) + (to ? 1 : 0)}
          onClear={() => {
            setSearch("");
            setRange("", "");
          }}
        />
        {page?.rows.length ? (
          <div className={`table-scroll ${loading ? "list-loading" : ""}`}>
            <table className="data-table ledger-table">
              <thead>
                <tr>
                  <th>DATE</th>
                  <th>ENTRY</th>
                  <th>DEBIT</th>
                  <th>CREDIT</th>
                  <th>RUNNING BALANCE</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{dateLabel(r.date)}</td>
                    <td>
                      <b>{r.label}</b>
                      <small>{r.detail}</small>
                    </td>
                    <td
                      className={`number ${r.debit ? "" : "is-empty"}`}
                      data-label="Debit"
                    >
                      {r.debit ? money(r.debit) : "—"}
                    </td>
                    <td
                      className={`number green ${r.credit ? "" : "is-empty"}`}
                      data-label="Credit"
                    >
                      {r.credit ? money(r.credit) : "—"}
                    </td>
                    <td className="number" data-label="Running balance">
                      <b>{money(r.balance)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title={
              search
                ? "Nothing matches that"
                : from || to
                  ? "Nothing in this period"
                  : "A clean page"
            }
            detail={
              search
                ? "Search looks at the entry and the line beneath it — a number, a name, a description."
                : from || to
                  ? "Try a wider date range, or clear the dates to see everything."
                  : "Invoices and payments will appear here automatically."
            }
          />
        )}
        <Pager
          total={page?.total ?? 0}
          limit={limit}
          offset={offset}
          onOffset={setOffset}
          noun="entries"
        />
      </section>
    </>
  );
}
