import { useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import * as api from "../api";
import {
  dateLabel,
  money,
  queryInvoices,
  type Customer,
  type Data,
  type Invoice,
} from "../domain";
import { useDebounced, useQuery } from "../lib/useQuery";
import Pager from "../components/Pager";

/**
 * The one place money comes in. Everything a customer can pay against sits in
 * one list: a balance carried over from before Opervia first, then invoices.
 * Uses the same paged server totals as Invoices, including settled records.
 */
export default function ReceivePayment({
  data,
  demo,
  initialCustomer = "",
  openings,
  onChoose,
  onChooseOpening,
}: {
  data: Data;
  demo: boolean;
  /** Opened from a customer's account: start on that customer. */
  initialCustomer?: string;
  /** Balances from before Opervia with something still owed. */
  openings: { customer: Customer; owed: number; date: string }[];
  onChoose: (invoice: Invoice) => void;
  onChooseOpening: (customerId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [customer, setCustomer] = useState(initialCustomer);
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
  const term = debounced.trim().toLowerCase();
  const carried = openings.filter(
    (o) =>
      (!customer || o.customer.id === customer) &&
      (!term || o.customer.name.toLowerCase().includes(term)),
  );
  return (
    <div className="form-body receive-picker">
      <p className="form-intro">
        Choose what is being paid. You can receive part or all of it.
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
          {offset === 0 &&
            carried.map((o) => (
              <button
                type="button"
                className="receive-invoice is-opening"
                key={o.customer.id}
                disabled={search !== debounced}
                onClick={() => onChooseOpening(o.customer.id)}
              >
                <span>
                  <b>{o.customer.name}</b>
                  <small>Before Opervia · since {dateLabel(o.date)}</small>
                </span>
                <span>
                  <b>{money(o.owed)}</b>
                  <small>To receive</small>
                </span>
                <ArrowRight size={17} />
              </button>
            ))}
          {result.loading && <p role="status">Loading invoices…</p>}
          {!result.loading && !result.data?.rows.length && !carried.length && (
            <p>Nothing matches. Try another name or invoice number.</p>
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
    </div>
  );
}
