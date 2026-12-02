import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Plus,
  Wallet,
} from "lucide-react";
import FilterBar from "../components/FilterBar";
import Pager from "../components/Pager";
import Empty from "../components/Empty";
import Stat from "../components/Stat";
import { dateLabel, money, type LedgerRow, type LedgerPage } from "../domain";

/** A first-class view of actual money moving, using the existing server cash ledger. */
export default function Transactions({
  page,
  loading,
  error,
  onRetry,
  limit,
  offset,
  setOffset,
  search,
  setSearch,
  from,
  to,
  setRange,
  onReceivePayment,
  onOpen,
  onAddExpense,
  onCustomerLedger,
}: {
  page: LedgerPage | null;
  loading: boolean;
  error: string;
  onRetry: () => void;
  limit: number;
  offset: number;
  setOffset: (offset: number) => void;
  search: string;
  setSearch: (search: string) => void;
  from: string;
  to: string;
  setRange: (from: string, to: string) => void;
  onReceivePayment: () => void;
  onOpen: (row: LedgerRow) => void;
  onAddExpense: () => void;
  onCustomerLedger: () => void;
}) {
  const active = Number(!!search) + Number(!!from) + Number(!!to);
  // One minus sign throughout: Intl writes a hyphen, the expense column a "−".
  const signed = (amount: number) =>
    amount < 0 ? `−${money(-amount)}` : money(amount);
  const figure = (amount: number | undefined) =>
    amount === undefined || error ? "—" : signed(amount);
  return (
    <>
      <div className="transactions-actions">
        <div className="button-row">
          <button
            type="button"
            className="btn primary"
            onClick={onReceivePayment}
          >
            <ArrowDownLeft size={17} /> Receive payment
          </button>
          <button
            type="button"
            className="btn secondary"
            onClick={onAddExpense}
          >
            <Plus size={16} />
            Add expense
          </button>
        </div>
        <button
          type="button"
          className="text-button"
          onClick={onCustomerLedger}
        >
          <BookOpen size={16} /> Customer balances
        </button>
      </div>
      <section
        className={`stats-grid transaction-stats ${loading ? "list-loading" : ""}`}
        aria-label="Transaction totals"
        aria-busy={loading}
      >
        <Stat
          title="Income received"
          value={figure(page?.credits)}
          hint={
            active
              ? "Across all matching transactions"
              : "All recorded payments"
          }
          icon={<ArrowDownLeft size={20} />}
        />
        <Stat
          title="Expenses paid"
          value={figure(page?.debits)}
          hint={
            active
              ? "Across all matching transactions"
              : "All recorded business expenses"
          }
          icon={<ArrowUpRight size={20} />}
        />
        <Stat
          title="Net cash movement"
          value={figure(page?.closing)}
          hint="Income minus expenses · not profit"
          icon={<Wallet size={20} />}
          featured
        />
      </section>
      <section className="panel transactions-panel">
        <div className="panel-heading">
          <div>
            <h2>All transactions</h2>
            <p>
              {page && !error
                ? `${page.total.toLocaleString("en-MU")} ${active ? "matching " : ""}transaction${page.total === 1 ? "" : "s"}`
                : "Income and expenses in one place"}{" "}
              · Oldest first
            </p>
          </div>
          <span className="transactions-currency">MUR · Mauritian rupee</span>
        </div>
        <FilterBar
          search={search}
          setSearch={setSearch}
          searchLabel="Search transactions"
          from={from}
          to={to}
          setRange={setRange}
          active={active}
          onClear={() => {
            setSearch("");
            setRange("", "");
          }}
        />
        <details className="transactions-explanation">
          <summary>About these totals</summary>
          <p>
            {active
              ? "Totals and running net cash include only transactions matching your filters, starting from zero."
              : "Running net cash starts at zero and adds each income payment, then subtracts each expense."}{" "}
            This is movement recorded in Opervia, not your bank balance. Income
            includes deposits and partial payments. Unpaid invoices appear in
            Customer balances.
          </p>
        </details>
        {error ? (
          <div className="error transaction-error" role="alert">
            <p>{error}</p>
            <button type="button" className="btn secondary" onClick={onRetry}>
              Retry transactions
            </button>
          </div>
        ) : !page && loading ? (
          <div className="empty" role="status">
            Loading transactions…
          </div>
        ) : page?.rows.length ? (
          <>
            {loading && (
              <p className="transactions-updating" role="status">
                Updating transactions…
              </p>
            )}
            <div
              className={`table-scroll ${loading ? "list-loading" : ""}`}
              aria-busy={loading}
            >
              <table
                className="data-table transactions-table"
                aria-label="Income and expense transactions"
              >
                <thead>
                  <tr>
                    <th scope="col">DATE</th>
                    <th scope="col">TYPE</th>
                    <th scope="col">REFERENCE & DETAILS</th>
                    <th scope="col">INCOME</th>
                    <th scope="col">EXPENSE</th>
                    <th scope="col">RUNNING NET CASH</th>
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((row) => {
                    const income = row.type === "Payment";
                    return (
                      <tr key={row.id} onClick={() => onOpen(row)}>
                        <td>{dateLabel(row.date)}</td>
                        <td>
                          <span
                            className={`transaction-kind ${income ? "income" : "expense"}`}
                          >
                            {income ? (
                              <ArrowDownLeft size={15} />
                            ) : (
                              <ArrowUpRight size={15} />
                            )}
                            {income ? "Income" : "Expense"}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="transaction-open"
                            aria-label={`Open ${income ? "payment" : "expense"}: ${row.detail}`}
                          >
                            <b>{income ? "Payment received" : row.label}</b>
                            <small>{row.detail}</small>
                          </button>
                        </td>
                        <td
                          className={`number transaction-income ${row.credit ? "" : "is-empty"}`}
                          data-label="Income"
                        >
                          {row.credit ? `+${money(row.credit)}` : "—"}
                        </td>
                        <td
                          className={`number transaction-expense ${row.debit ? "" : "is-empty"}`}
                          data-label="Expense"
                        >
                          {row.debit ? `−${money(row.debit)}` : "—"}
                        </td>
                        <td className="number" data-label="Running net cash">
                          <b>{signed(row.balance)}</b>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <Empty
            title={
              active ? "No transactions match" : "Your money, line by line"
            }
            detail={
              active
                ? "Try a different description, invoice number, or date range."
                : "Record an invoice payment or an expense and it will appear here automatically."
            }
          />
        )}
        {!error && (
          <Pager
            total={page?.total ?? 0}
            limit={limit}
            offset={offset}
            onOffset={setOffset}
            noun="transactions"
          />
        )}
      </section>
    </>
  );
}
