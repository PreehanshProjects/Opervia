import {
  ArrowDownLeft,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Printer,
} from "lucide-react";
import { openOutside, telLink, whatsappLink } from "../lib/send";
import Empty from "../components/Empty";
import FilterBar from "../components/FilterBar";
import Pager from "../components/Pager";
import { dateLabel, money, type Customer, type LedgerPage } from "../domain";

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
  ledgerCustomer,
  setLedgerCustomer,
  onReceive,
  onNewInvoice,
  onEditCustomer,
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
  ledgerCustomer: string;
  setLedgerCustomer: (id: string) => void;
  /** The account's own moves, offered once a single customer is open. */
  onReceive: (customerId: string) => void;
  onNewInvoice: (customerId: string) => void;
  onEditCustomer: (c: Customer) => void;
}) {
  const filtered = !!(search || from || to);
  const selected = customers.find((c) => c.id === ledgerCustomer);
  return (
    <>
      <div className={`ledger-summary ${selected ? "is-account" : ""}`}>
        <div>
          <span>{selected ? "OWES YOU" : "CUSTOMERS OWE YOU"}</span>
          <h2>{money(page?.closing ?? 0)}</h2>
          <p>
            {selected
              ? [selected.address, selected.phone]
                  .filter(Boolean)
                  .join(" · ") || "Invoices and opening balance, less payments"
              : "Invoices and opening balances, less payments"}
          </p>
          {selected?.phone.trim() && (
            <div className="account-contact">
              <button
                type="button"
                className="text-button"
                onClick={() => openOutside(telLink(selected.phone))}
              >
                <Phone size={14} />
                Call
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  openOutside(
                    whatsappLink(selected.phone, `Hello ${selected.name}, `),
                  )
                }
              >
                <MessageCircle size={14} />
                WhatsApp
              </button>
            </div>
          )}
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
        </div>
        {/* The account's moves sit with the account. A statement is one
            customer's account on paper, so it only exists here. */}
        {selected && (
          <div className="account-actions">
            <button
              type="button"
              className="btn primary"
              onClick={() => onReceive(selected.id)}
            >
              <ArrowDownLeft size={16} />
              Receive payment
            </button>
            <button
              type="button"
              className="btn secondary"
              onClick={() => onNewInvoice(selected.id)}
            >
              <Plus size={16} />
              New invoice
            </button>
            <button
              type="button"
              className="btn secondary"
              onClick={() => onPrintStatement(selected)}
            >
              <Printer size={15} />
              Print statement
            </button>
            <button
              type="button"
              className="btn secondary"
              onClick={() => onEditCustomer(selected)}
            >
              <Pencil size={15} />
              Edit details
            </button>
          </div>
        )}
      </div>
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
