import { useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import * as api from "../api";
import {
  dateLabel,
  money,
  queryInvoices,
  type Data,
  type Invoice,
} from "../domain";
import { useDebounced, useQuery } from "../lib/useQuery";
import Pager from "../components/Pager";

/** Uses the same paged server totals as Invoices, including settled records. */
export default function ReceivePayment({
  data,
  demo,
  onChoose,
  onBalances,
}: {
  data: Data;
  demo: boolean;
  onChoose: (invoice: Invoice) => void;
  /** Opens Customer balances, on the customer picked here if there is one. */
  onBalances: (customer: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [customer, setCustomer] = useState("");
  const [offset, setOffset] = useState(0);
  const debounced = useDebounced(search, 250);
  const q = {
    search: debounced,
    customer_id: customer || undefined,
    limit: 10,
    offset,
  };
  const result = useQuery(
    () =>
      demo ? Promise.resolve(queryInvoices(data, q)) : api.listInvoices(q),
    JSON.stringify(q),
  );
  return (
    <div className="form-body receive-picker">
      <p className="form-intro">
        Choose the invoice being paid. You can receive part or all of the
        balance.
      </p>
      <label>
        Customer
        <select
          value={customer}
          onChange={(e) => {
            setCustomer(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">All customers</option>
          {data.customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="receive-search">
        <span>
          <Search size={15} /> Find an invoice
        </span>
        <input
          type="search"
          placeholder="Invoice number or customer"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setOffset(0);
          }}
        />
      </label>
      {result.error ? (
        <div className="error" role="alert">
          {result.error}
          <button
            type="button"
            className="btn secondary"
            onClick={result.reload}
          >
            Retry invoices
          </button>
        </div>
      ) : (
        <div className="receive-invoices" aria-busy={result.loading}>
          {result.loading && <p role="status">Loading invoices…</p>}
          {!result.loading && !result.data?.rows.length && (
            <p>No invoices match. Try another name or invoice number.</p>
          )}
          {result.data?.rows.map((i) => (
            <button
              type="button"
              className="receive-invoice"
              key={i.id}
              disabled={
                result.loading ||
                search !== debounced ||
                i.voided ||
                i.balance_due <= 0
              }
              onClick={() => onChoose(i)}
            >
              <span>
                <b>{i.customer.name}</b>
                <small>
                  {i.number} · {dateLabel(i.date)}
                </small>
              </span>
              <span>
                <b>{money(i.balance_due)}</b>
                <small>
                  {i.voided
                    ? "Void"
                    : i.balance_due <= 0
                      ? "Paid"
                      : "To receive"}
                </small>
              </span>
              <ArrowRight size={17} />
            </button>
          ))}
        </div>
      )}
      {!result.error && (
        <Pager
          total={result.data?.total ?? 0}
          limit={10}
          offset={offset}
          onOffset={setOffset}
          noun="invoices"
        />
      )}
      <button
        type="button"
        className="text-button"
        onClick={() => onBalances(customer)}
      >
        Receive against an opening balance
      </button>
    </div>
  );
}
