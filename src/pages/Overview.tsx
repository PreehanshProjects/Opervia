import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  FileText,
  Plus,
  Printer,
  Receipt,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import Stat from "../components/Stat";
import InvoiceTable from "../components/InvoiceTable";
import {
  money,
  roundMoney,
  type InvoiceRow,
  type PeriodSummary,
  type Summary,
} from "../domain";

/** How a month compares with the one before, in words. */
function versus(now: number, last: number, lastLabel: string) {
  if (!last)
    return now ? `Nothing in ${lastLabel}` : `Nothing in ${lastLabel} either`;
  const change = Math.round(((now - last) / last) * 100);
  const trend =
    change === 0
      ? "the same"
      : change > 0
        ? `up ${change}%`
        : `down ${-change}%`;
  return `${money(last)} in ${lastLabel} · ${trend}`;
}
import type { Page } from "../lib/nav";

export default function Overview({
  demo,
  setup,
  period,
  totals,
  recent,
  loading,
  outstanding,
  openingOwed,
  received,
  expenses,
  go,
  openNew,
  onBlank,
  onOpenInvoice,
  onAddCustomer,
  onReceivePayment,
  onAddExpense,
  onReviewOverdue,
}: {
  demo: boolean;
  /** First-run progress; null once there is nothing left to set up. */
  setup: { business: boolean; customer: boolean; invoice: boolean } | null;
  /**
   * This month and last, from period_summary(). Null until it loads, or when
   * the server predates it; Home then shows the all-time figures alone.
   */
  period: {
    now: PeriodSummary;
    last: PeriodSummary;
    nowLabel: string;
    lastLabel: string;
  } | null;
  /** Whole-workspace figures from the server; null until the first load lands. */
  totals: Summary | null;
  recent: InvoiceRow[];
  loading: boolean;
  outstanding: number;
  /** Part of `outstanding` that predates Opervia, so the hint can stay truthful. */
  openingOwed: number;
  received: number;
  expenses: number;
  go: (p: Page) => void;
  openNew: () => void;
  onBlank: () => void;
  onOpenInvoice: (i: InvoiceRow) => void;
  onAddCustomer: () => void;
  onReceivePayment: () => void;
  onAddExpense: () => void;
  onReviewOverdue: () => void;
}) {
  const [view, setView] = useState<"month" | "all">("month");
  const month = view === "month" && period ? period : null;
  const unpaidCount = totals?.unpaidCount ?? 0;
  const overdueCount = totals?.overdueCount ?? 0;
  const steps = setup
    ? [
        {
          done: setup.business,
          title: "Add your business details",
          detail: "Name, BRN and bank details, printed on every invoice.",
          action: () => go("Settings"),
        },
        {
          done: setup.customer,
          title: "Add your first customer",
          detail: "Saved once, ready for every invoice after.",
          action: onAddCustomer,
        },
        {
          done: setup.invoice,
          title: "Create your first invoice",
          detail: "Print it or save it as a PDF for your customer.",
          action: openNew,
        },
      ]
    : [];
  const next = steps.findIndex((s) => !s.done);
  return (
    <>
      {setup && (
        <section className="first-run" aria-label="Getting started">
          <div className="first-run-head">
            <h2>Three steps to your first invoice</h2>
            <span>{steps.filter((s) => s.done).length} of 3 done</span>
          </div>
          <ol>
            {steps.map((s, i) => (
              <li
                key={s.title}
                className={s.done ? "done" : i === next ? "next" : ""}
              >
                <button type="button" onClick={s.action}>
                  <span className="step-mark" aria-hidden="true">
                    {s.done ? <Check size={15} strokeWidth={2.6} /> : i + 1}
                  </span>
                  <span>
                    <b>{s.title}</b>
                    <small>{s.done ? "Done" : s.detail}</small>
                  </span>
                  <ArrowRight size={17} />
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="stats-grid">
        {period && (
          <div className="period-bar">
            <div
              className="period-switch"
              role="group"
              aria-label="Figures for"
            >
              <button
                type="button"
                aria-pressed={view === "month"}
                onClick={() => setView("month")}
              >
                This month
              </button>
              <button
                type="button"
                aria-pressed={view === "all"}
                onClick={() => setView("all")}
              >
                All time
              </button>
            </div>
            <p>
              {month
                ? `Billed in ${month.nowLabel}: ${money(month.now.billed)} · ${month.now.invoices} ${month.now.invoices === 1 ? "invoice" : "invoices"}${month.now.credited ? ` · ${money(month.now.credited)} credited` : ""}`
                : "Since you started using Opervia"}
            </p>
          </div>
        )}
        <Stat
          title="Outstanding invoices"
          value={money(outstanding)}
          hint={
            openingOwed > 0
              ? `${unpaidCount} ${unpaidCount === 1 ? "invoice" : "invoices"}, plus ${money(openingOwed)} from before Opervia`
              : `${unpaidCount} ${unpaidCount === 1 ? "invoice" : "invoices"} awaiting payment`
          }
          icon={<FileText size={19} />}
          featured
        />
        {month ? (
          <>
            <Stat
              className="strip-start"
              title={`Received in ${month.nowLabel}`}
              value={money(month.now.received)}
              hint={versus(
                month.now.received,
                month.last.received,
                month.lastLabel,
              )}
              icon={<ArrowDownLeft size={20} />}
            />
            <Stat
              title={`Spent in ${month.nowLabel}`}
              value={money(month.now.expenses)}
              hint={versus(
                month.now.expenses,
                month.last.expenses,
                month.lastLabel,
              )}
              icon={<ArrowUpRight size={20} />}
            />
            <Stat
              className="strip-end"
              title={`Net cash movement, ${month.nowLabel}`}
              value={money(roundMoney(month.now.received - month.now.expenses))}
              hint="Received minus spent. Not profit."
              icon={<Wallet size={19} />}
            />
          </>
        ) : (
          <>
            <Stat
              className="strip-start"
              title="Payments received"
              value={money(received)}
              hint="All recorded customer payments"
              icon={<ArrowDownLeft size={20} />}
            />
            <Stat
              title="Business expenses"
              value={money(expenses)}
              hint={`${totals?.expenseCount ?? 0} ${totals?.expenseCount === 1 ? "expense" : "expenses"} recorded`}
              icon={<ArrowUpRight size={20} />}
            />
            <Stat
              className="strip-end"
              title="Net cash movement"
              value={money(roundMoney(received - expenses))}
              hint="Payments received minus expenses"
              icon={<Wallet size={19} />}
            />
          </>
        )}
      </section>
      {/* Phones only. The four things done at a counter, in one thumb row. The
          heading buttons and the money actions below stand down there, so each
          action still exists exactly once on screen. */}
      <nav className="overview-quick" aria-label="Quick actions">
        <button type="button" className="primary" onClick={openNew}>
          <Plus size={20} />
          New invoice
        </button>
        <button type="button" onClick={onReceivePayment}>
          <ArrowDownLeft size={20} />
          Receive payment
        </button>
        <button type="button" onClick={onAddExpense}>
          <ArrowUpRight size={20} />
          Add expense
        </button>
        <button type="button" onClick={onBlank}>
          <Printer size={20} />
          Blank invoice
        </button>
      </nav>
      <div className="overview-money-actions">
        <button className="btn primary" onClick={onReceivePayment}>
          <ArrowDownLeft size={17} />
          Receive payment
        </button>
        <button className="btn secondary" onClick={onAddExpense}>
          <Plus size={17} />
          Add expense
        </button>
      </div>
      <section className="overview-grid">
        <div className="panel">
          <div className="panel-heading">
            <div>
              <h2>Recent invoices</h2>
              <p>Your latest business, all in one place.</p>
            </div>
            <button
              type="button"
              className="text-button"
              onClick={() => go("Invoices")}
            >
              View all <ArrowRight size={15} />
            </button>
          </div>
          <div className={loading ? "list-loading" : ""}>
            <InvoiceTable
              invoices={recent}
              onOpen={onOpenInvoice}
              onNew={openNew}
            />
          </div>
        </div>
        <div className="right-stack">
          <div className={`collect-card ${overdueCount ? "" : "is-clear"}`}>
            <div className="collect-icon">
              <Receipt size={23} />
            </div>
            <span className="eyebrow">A GENTLE REMINDER</span>
            <h2>{overdueCount ? "Time to follow up." : "Looking good."}</h2>
            <p>
              {overdueCount
                ? `${overdueCount} ${overdueCount === 1 ? "invoice is" : "invoices are"} past the due date. A friendly reminder can go a long way.`
                : "No overdue invoices. Keep your books up to date as your business grows."}
            </p>
            <strong>{money(totals?.overdueAmount ?? 0)}</strong>
            <button type="button" onClick={onReviewOverdue}>
              See who's late <ArrowRight size={16} />
            </button>
          </div>
          <div className="panel quick-panel">
            <h3>Start something new</h3>
            <button type="button" onClick={openNew}>
              <span>
                <FileText size={18} />
                Create an invoice
              </span>
              <Plus size={16} />
            </button>
            <button type="button" onClick={onAddCustomer}>
              <span>
                <Users size={18} />
                Add a customer
              </span>
              <Plus size={16} />
            </button>
            <button type="button" onClick={onAddExpense}>
              <span>
                <Wallet size={18} />
                Record an expense
              </span>
              <Plus size={16} />
            </button>
          </div>
        </div>
      </section>
      <div className="bottom-note">
        <ShieldCheck size={16} />
        {demo
          ? "Explore freely. These are fictional transactions, inspired by your invoice format."
          : "Your invoices and payments are stored in your private Supabase workspace."}
        <span>MUR · Mauritian rupee</span>
      </div>
    </>
  );
}
