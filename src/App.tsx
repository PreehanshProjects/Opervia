import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Contrast,
  Copy,
  Download,
  FileMinus,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import * as api from "./api";
import {
  type Customer,
  type Data,
  type Expense,
  type Invoice,
  type InvoiceInput,
  type InvoiceRow,
  type CreditNote,
  emptyData,
  defaultBusiness,
  today,
  plusDays,
  money,
  dateLabel,
  paid,
  balance,
  status,
  canDeleteCustomer,
  canDeleteInvoice,
  canEditInvoice,
  invoiceCountFor,
  openingFor,
  openingPaid,
  openingOutstanding,
  totalOpeningOutstanding,
  queryInvoices,
  queryExpenses,
  queryLedger,
  summarise,
  summarisePeriod,
  monthSpan,
  type ExpenseQuery,
  type InvoiceQuery,
  type LedgerQuery,
  type LedgerRow,
  type Payment,
  type Summary,
  totals,
  validateInvoice,
  ledger,
  toCsv,
  CSV_MIME,
  roundMoney,
} from "./domain";
import { makeDemo } from "./demo";
import Auth from "./Auth";
import InvoicePrint from "./InvoicePrint";
import StatementPrint from "./StatementPrint";
import ModalShell from "./components/ModalShell";
import WriteError from "./components/WriteError";
import ConfirmDialog from "./components/ConfirmDialog";
import Sidebar from "./components/Sidebar";
import Topbar from "./components/Topbar";
import BottomNav from "./components/BottomNav";
import Overview from "./pages/Overview";
import Invoices from "./pages/Invoices";
import Ledger from "./pages/Ledger";
import Transactions from "./pages/Transactions";
import Customers from "./pages/Customers";
import Expenses from "./pages/Expenses";
import CustomerForm from "./forms/CustomerForm";
import BusinessForm from "./forms/BusinessForm";
import InvoiceForm from "./forms/InvoiceForm";
import ReceivePayment from "./forms/ReceivePayment";
import OpeningPaymentForm from "./forms/OpeningPaymentForm";
import SectionTabs from "./components/SectionTabs";
import { useOnline } from "./lib/useOnline";
import {
  creditNoteMessage,
  invoiceMessage,
  safeFilename,
  openOutside,
  reminderMessage,
  sharePdf,
  telLink,
  whatsappLink,
} from "./lib/send";
import Late, { groupLate } from "./pages/Late";
import { creditNotePdf, invoicePdf } from "./lib/pdf";
import CreditNoteForm from "./forms/CreditNoteForm";
import CreditNotePrint from "./CreditNotePrint";
import { useExpenseDraft } from "./lib/useExpenseDraft";
import PaymentForm from "./forms/PaymentForm";
import ExpenseForm from "./forms/ExpenseForm";
import { clearRescuedDraft, hasRescuedDraft } from "./lib/draft";
import { errorText, isConnectionError } from "./lib/errors";
import { useDebounced, useQuery } from "./lib/useQuery";
import Pager from "./components/Pager";
import FilterBar from "./components/FilterBar";
import { isNative, printDocument, saveTextFile } from "./lib/platform";
import { readMonoPrint, saveMonoPrint } from "./lib/printStyle";
import {
  applyTheme,
  readTheme,
  watchSystemTheme,
  type Theme,
} from "./lib/theme";
import { initBackButton, initNative, setNativeTheme } from "./lib/native";
import type { Modal, Page } from "./lib/nav";

/** Rows per page. Tuned for a phone: a page you can thumb through, not scroll. */
const PAGE = 25;
const LEDGER_PAGE = 50;

/**
 * Switches the sheet between the brand greens and black-and-white.
 *
 * It sits in the print toolbar rather than in Settings because it is decided by
 * what comes out of the printer, and the preview beside it is the only place
 * that question can be answered. The choice is remembered, so a business with a
 * mono laser sets it once.
 */
function InkToggle({
  mono,
  onChange,
}: {
  mono: boolean;
  onChange: (mono: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="btn secondary toggle"
      // A toggle keeps one name and reports its state; renaming it to the
      // action ("Colour") would make the pressed state read backwards.
      aria-pressed={mono}
      onClick={() => onChange(!mono)}
    >
      <Contrast size={16} />
      Black &amp; white
    </button>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(!!api.supabase);
  const [recovery, setRecovery] = useState(
    new URLSearchParams(location.search).has("recovery"),
  );
  const [demo, setDemo] = useState(false);
  const [data, setData] = useState<Data>(emptyData);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState<Page>("Overview");
  const [modal, setModal] = useState<Modal>(null);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [search, setSearch] = useState("");
  // Typing must not fire a query per keystroke.
  const debouncedSearch = useDebounced(search.trim(), 300);
  const [filter, setFilter] = useState("All");
  const [invoiceCustomer, setInvoiceCustomer] = useState("");
  const [expenseCategory, setExpenseCategory] = useState("All");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [invoiceOffset, setInvoiceOffset] = useState(0);
  const [expenseOffset, setExpenseOffset] = useState(0);
  const [ledgerOffset, setLedgerOffset] = useState(0);
  const [ledgerCustomer, setLedgerCustomer] = useState("");
  // Gathered in full when the statement is opened, so the sheet shows the whole
  // account rather than whichever page of it happened to be on screen.
  const [statement, setStatement] = useState<{
    customer: Customer;
    rows: LedgerRow[];
    debits: number;
    credits: number;
    closing: number;
    from: string;
    to: string;
  } | null>(null);
  const [customerEdit, setCustomerEdit] = useState<Customer | undefined>();
  const [expenseEdit, setExpenseEdit] = useState<Expense | undefined>();
  const expenseDraftState = useExpenseDraft(session?.user.id, demo);
  const { draft: expenseDraft, setDraft: setExpenseDraft } = expenseDraftState;
  const [transactionDetail, setTransactionDetail] = useState<Payment | null>(
    null,
  );
  const [transactionError, setTransactionError] = useState("");
  const [transactionRow, setTransactionRow] = useState<LedgerRow | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  // Sending an invoice: the PDF is being made, or is made and waiting for the
  // tap a browser insists on before it will open the share sheet.
  const [sending, setSending] = useState(false);
  // Credit notes on the open invoice: the form, and the one being viewed.
  const [creditOpen, setCreditOpen] = useState(false);
  const [creditView, setCreditView] = useState<CreditNote | null>(null);
  const [sendReady, setSendReady] = useState<{
    blob: Blob;
    filename: string;
    text: string;
    phone?: string;
  } | null>(null);
  // Receive payment: the customer it opened on, and an opening balance chosen
  // in place of an invoice.
  const [receiveCustomer, setReceiveCustomer] = useState("");
  const [receiveOpening, setReceiveOpening] = useState<string | null>(null);
  // Set when "Add customer" is used from inside the invoice form. The customer
  // dialog then stacks on top instead of replacing the invoice dialog, so the
  // half-typed invoice is never unmounted.
  const [customerOverInvoice, setCustomerOverInvoice] = useState(false);
  const [presetCustomer, setPresetCustomer] = useState("");
  // The carbon copy: a previous invoice used as the starting point for a new one.
  const [template, setTemplate] = useState<InvoiceInput | null>(null);
  // The pending destructive action, if any. One state for every such action so
  // they all get the same dialog and the same language.
  const [confirming, setConfirming] = useState<
    | { kind: "void"; invoice: Invoice }
    | { kind: "deleteInvoice"; invoice: Invoice }
    | { kind: "customer"; customer: Customer }
    | { kind: "expense"; expense: Expense }
    | null
  >(null);
  // The open invoice, reopened for correction. Only ever set for one that has
  // had nothing paid against it.
  const [editing, setEditing] = useState(false);
  // Ink: the invoice prints in the brand greens, or in black and grey only.
  const [mono, setMono] = useState(readMonoPrint);
  // Settings holds edits in its own form state until Save is pressed. Leaving
  // the page would discard them silently, which is how an uploaded logo gets
  // lost between choosing the file and saving.
  const [settingsDirty, setSettingsDirty] = useState(false);
  /** Where the user tried to go while Settings had unsaved edits. */
  const [pendingPage, setPendingPage] = useState<Page | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  // Bumped after every write; the list views watch it and reload their page.
  const [dataVersion, setDataVersion] = useState(0);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [sessionEnded, setSessionEnded] = useState(false);
  const deliberateSignOut = useRef(false);
  const loadGeneration = useRef(0);
  useEffect(() => {
    if (!api.supabase) return;
    api.supabase.auth.getSession().then(({ data, error }) => {
      if (error) setError(error.message);
      setSession(data.session);
      setAuthLoading(false);
    });
    const { data: listener } = api.supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setAuthLoading(false);
        if (event === "PASSWORD_RECOVERY") setRecovery(true);
        if (event === "SIGNED_OUT") {
          loadGeneration.current++;
          setData(emptyData());
          setSelected(null);
          setModal(null);
          setCustomerOverInvoice(false);
          // An expiry mid-invoice is not a sign-out the user asked for. The
          // draft saved by InvoiceForm survives so it can be offered back.
          setSessionEnded(!deliberateSignOut.current && hasRescuedDraft());
          deliberateSignOut.current = false;
        }
      },
    );
    return () => listener.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (session && !demo && !recovery) void refresh();
  }, [session?.user.id, demo, recovery]);
  // Signed back in after an expiry that interrupted an invoice: reopen it.
  useEffect(() => {
    if (!session || !sessionEnded) return;
    setSessionEnded(false);
    if (hasRescuedDraft()) {
      setSelected(null);
      setModal("invoice");
    }
  }, [session?.user.id, sessionEnded]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);
  // The floating action only earns its place once the heading's "New invoice"
  // has scrolled away. While the page is short it stays hidden, so it can never
  // sit on top of a row the user is trying to tap.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 150);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => setScrolled(window.scrollY > 150), [page]);
  // A filter change always returns to page one: staying on page 4 of a narrower
  // result set shows an empty table and reads as "no records".
  useEffect(() => {
    setInvoiceOffset(0);
    setExpenseOffset(0);
    setLedgerOffset(0);
  }, [
    debouncedSearch,
    filter,
    invoiceCustomer,
    expenseCategory,
    from,
    to,
    ledgerCustomer,
  ]);
  // Theme: apply on change, and follow the device while set to "system".
  useEffect(() => {
    const resolved = applyTheme(theme, true);
    if (isNative()) void setNativeTheme(resolved);
  }, [theme]);
  useEffect(
    () =>
      watchSystemTheme(() => {
        if (theme === "system") {
          const resolved = applyTheme("system");
          if (isNative()) void setNativeTheme(resolved);
        }
      }),
    [theme],
  );
  // Native shell wiring. Both are no-ops in the browser.
  useEffect(() => initNative(() => setRecovery(true)), []);
  // Android's back button reads through the same hierarchy the user sees:
  // stacked dialog, then dialog, then back to Overview, then leave the app.
  const backRef = useRef<() => boolean>(() => false);
  backRef.current = () => {
    if (busy) return true;
    if (pendingPage) {
      setPendingPage(null);
      return true;
    }
    if (confirming) {
      setConfirming(null);
      setError("");
      return true;
    }
    if (modal || customerOverInvoice) {
      // Use the visible dialog's close action so native Back respects unsaved edits too.
      document
        .querySelector<HTMLButtonElement>(
          ".modal:not([inert]) .modal-header button",
        )
        ?.click();
      return true;
    }
    if (page !== "Overview") {
      go("Overview");
      return true;
    }
    return false;
  };
  useEffect(() => initBackButton(() => backRef.current()), []);
  async function refresh() {
    const generation = ++loadGeneration.current;
    setLoading(true);
    setError("");
    try {
      // Reference data and the headline figures. Transactions are queried per
      // view, so opening a workspace with years of history costs the same as an
      // empty one.
      const [next, totals] = await Promise.all([
        api.loadReference(),
        api.loadSummary(),
      ]);
      if (generation !== loadGeneration.current) return;
      setData(next);
      setSummary(totals);
    } catch (e) {
      if (generation === loadGeneration.current) setError(errorText(e));
    } finally {
      if (generation === loadGeneration.current) setLoading(false);
    }
  }
  // Re-runs the last failed write. Every write carries a client-generated id and
  // the database functions are idempotent, so a retry cannot duplicate a record.
  const lastWrite = useRef<{ work: () => Promise<void>; success: string }>(
    null,
  );
  const [canRetry, setCanRetry] = useState(false);
  // The last save failed for want of a signal, and should go again on its own
  // when the connection returns. Safe because every write carries its own id.
  const [waitingForSignal, setWaitingForSignal] = useState(false);
  const online = useOnline();
  async function act(work: () => Promise<void>, success: string) {
    if (busy) return;
    lastWrite.current = { work, success };
    setBusy(true);
    setError("");
    setCanRetry(false);
    setWaitingForSignal(false);
    try {
      await work();
      setNotice(success);
      // Every successful write invalidates the list views. Doing it here rather
      // than in sync() covers demo mode too, which writes to state directly.
      setDataVersion((v) => v + 1);
      return true;
    } catch (e) {
      const offline = !demo && isConnectionError(e);
      setError(
        offline
          ? "No connection, so this has not been saved yet. Everything you entered is still here."
          : errorText(e),
      );
      setCanRetry(true);
      setWaitingForSignal(offline);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function retryWrite() {
    const last = lastWrite.current;
    if (!last || busy) return;
    return await act(last.work, last.success);
  }
  /**
   * Called after every write. It refreshes reference data and the headline
   * figures, then bumps a token the list views watch, so each reloads only its
   * own page instead of the whole workspace being fetched again.
   */
  async function sync() {
    if (demo) return data;
    const [next, figuresNext] = await Promise.all([
      api.loadReference(),
      api.loadSummary(),
    ]);
    setData(next);
    setSummary(figuresNext);
    return next;
  }
  async function voidInvoice(invoice: Invoice) {
    const ok = await act(async () => {
      if (demo)
        setData((d) => ({
          ...d,
          invoices: d.invoices.map((i) =>
            i.id === invoice.id ? { ...i, voided: true } : i,
          ),
        }));
      else {
        await api.voidInvoice(invoice.id);
        await sync();
      }
    }, "Invoice voided");
    if (ok) setConfirming(null);
  }
  async function removeCustomer(customer: Customer) {
    const ok = await act(async () => {
      if (demo) {
        // Demo holds every record in memory, so it can check for itself.
        if (
          !canDeleteCustomer(
            customer.id,
            data,
            invoiceCountFor(customer.id, data.invoices),
          )
        )
          throw new Error(
            "This customer now has invoices, so their details stay on record.",
          );
        setData((d) => ({
          ...d,
          customers: d.customers.filter((c) => c.id !== customer.id),
        }));
      } else {
        // public.delete_customer re-checks against the records themselves and
        // raises the reason, which is the only check that can be trusted: the
        // list may have changed since the dialog opened, and the browser has no
        // invoices to count in the first place.
        await api.deleteCustomer(customer.id);
        await sync();
      }
    }, "Customer deleted");
    if (ok) {
      setConfirming(null);
      closeModal();
      // Deleted from inside their own account: there is no account left to show.
      if (ledgerCustomer === customer.id) {
        setLedgerCustomer("");
        go("Customers");
      }
    }
  }
  /** Exports a CSV and confirms it: a silent download looks like nothing happened. */
  async function exportCsv(filename: string, rows: unknown[][]) {
    try {
      await saveTextFile(filename, toCsv(rows), CSV_MIME);
      setNotice(isNative() ? "CSV ready to share" : "Exported " + filename);
    } catch (e) {
      setError(errorText(e));
    }
  }
  /**
   * Every row the current filters match, gathered a page at a time.
   *
   * An export built from the rows on screen is a file that looks complete and
   * is not — the same trap the server-side totals exist to avoid. The server
   * caps a page at 500, so a long book is fetched in several passes.
   */
  /**
   * Opens a customer's statement, gathering their whole account first.
   *
   * The figures come from the query itself rather than from the rows gathered,
   * so the sheet's "amount due" is the server's number and not arithmetic done
   * over a list in the browser.
   */
  async function openStatement(customer: Customer) {
    const q: LedgerQuery = {
      customer_id: customer.id,
      from: from || undefined,
      to: to || undefined,
      mode: "account",
    };
    try {
      const head = demo
        ? queryLedger(data, { ...q, limit: 1 })
        : await api.listLedger({ ...q, limit: 1 });
      const rows = await allMatching((limit, offset) => {
        const paged = { ...q, limit, offset };
        return demo
          ? Promise.resolve(queryLedger(data, paged))
          : api.listLedger(paged);
      });
      setStatement({
        customer,
        rows,
        debits: Number(head.debits),
        credits: Number(head.credits),
        closing: Number(head.closing),
        from,
        to,
      });
      setModal("statement");
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function allMatching<T>(
    fetchPage: (
      limit: number,
      offset: number,
      // Structural, not domain.Page: "Page" here is this file's nav-page union.
    ) => Promise<{ rows: T[]; total: number }>,
  ): Promise<T[]> {
    const size = 500;
    const rows: T[] = [];
    // Step by what actually came back: the server caps a page (invoices at
    // 200), and stepping by the size asked for would skip the rest.
    for (let offset = 0; ;) {
      const page = await fetchPage(size, offset);
      rows.push(...page.rows);
      offset += page.rows.length;
      if (!page.rows.length || rows.length >= page.total) return rows;
    }
  }
  async function removeExpense(expense: Expense) {
    const ok = await act(async () => {
      if (demo)
        setData((d) => ({
          ...d,
          expenses: d.expenses.filter((e) => e.id !== expense.id),
        }));
      else {
        await api.deleteExpense(expense.id);
        await sync();
      }
    }, "Expense deleted");
    if (ok) {
      setConfirming(null);
      closeModal();
    }
  }
  // Printing is the deliverable, so a platform that cannot print must say so
  // rather than let the button appear to do nothing — and one that can must
  // confirm the file exists, because a PDF saved silently looks like a PDF that
  // was never saved. Only Android can prove it; a browser tells its page nothing
  // about what its print dialog did, so on web this stays quiet rather than
  // claiming a save it cannot see.
  async function print(documentName: string) {
    try {
      const outcome = await printDocument(documentName);
      if (outcome === "unsupported")
        setError(
          "Printing is not available on this device yet. Open Opervia in a browser to print or save a PDF.",
        );
      else if (outcome === "completed")
        setNotice(`${documentName} saved successfully`);
      else if (outcome === "failed")
        setError(
          "That print job did not finish. Please try again, or pick a different destination.",
        );
      // "cancelled" is the user changing their mind, and "unknown" is a
      // platform that will not say. Neither is news.
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function updateInvoice(input: InvoiceInput) {
    return await act(async () => {
      validateInvoice(input);
      if (demo) {
        const existing = data.invoices.find((i) => i.id === input.id)!;
        const customer = data.customers.find(
          (c) => c.id === input.customer_id,
        )!;
        // The number, the id and the void flag are the invoice's identity and
        // survive the correction; everything else is re-issued from the form.
        const updated: Invoice = {
          ...existing,
          customer_id: input.customer_id,
          customer: { ...customer },
          business: { ...data.business },
          date: input.date,
          due_date: input.due_date,
          items: input.items.map((item) => ({ ...item })),
          notes: input.notes,
          tax_rate: input.tax_rate,
          ...totals(input.items, input.tax_rate),
        };
        setData((d) => ({
          ...d,
          invoices: d.invoices.map((i) => (i.id === input.id ? updated : i)),
          payments: input.deposit
            ? [
                ...d.payments,
                {
                  id: crypto.randomUUID(),
                  invoice_id: input.id,
                  date: input.date,
                  amount: input.deposit,
                  method: input.method,
                  reference: "Initial deposit",
                },
              ]
            : d.payments,
        }));
        setSelected(updated);
      } else {
        await api.updateInvoice(input);
        await sync();
        setSelected(await api.getInvoice(input.id));
      }
    }, "Invoice updated");
  }
  async function removeInvoice(invoice: Invoice) {
    const ok = await act(async () => {
      if (demo)
        setData((d) => ({
          ...d,
          invoices: d.invoices.filter((i) => i.id !== invoice.id),
          payments: d.payments.filter((p) => p.invoice_id !== invoice.id),
        }));
      else {
        await api.deleteInvoice(invoice.id);
        await sync();
      }
    }, "Invoice deleted");
    if (ok) {
      setConfirming(null);
      closeModal();
    }
  }
  function changeMono(next: boolean) {
    setMono(next);
    saveMonoPrint(next);
  }
  function go(p: Page) {
    if (settingsDirty && page === "Settings" && p !== "Settings") {
      setPendingPage(p);
      return;
    }
    if (page === "Settings" && p !== "Settings") setSettingsDirty(false);
    setPage(p);
    setSearch("");
    setFilter("All");
    setInvoiceCustomer("");
    setExpenseCategory("All");
    setFrom("");
    setTo("");
    setInvoiceOffset(0);
    setExpenseOffset(0);
    setLedgerOffset(0);
    window.scrollTo({ top: 0 });
  }
  function clearFilters() {
    setSearch("");
    setFilter("All");
    setInvoiceCustomer("");
    setExpenseCategory("All");
    setFrom("");
    setTo("");
  }
  function openNew() {
    setTemplate(null);
    setSelected(null);
    setModal("invoice");
    setError("");
  }
  // Last week's sheet under this week's blank one: everything but the dates,
  // the deposit and the identity carries over.
  function invoiceAgain(source: Invoice) {
    clearRescuedDraft();
    setTemplate({
      id: crypto.randomUUID(),
      customer_id: source.customer_id,
      date: today(),
      due_date: plusDays(today(), 30),
      items: source.items.map((i) => ({ ...i })),
      notes: source.notes,
      tax_rate: source.tax_rate,
      deposit: 0,
      method: "Cash",
    });
    setSelected(null);
    setModal("invoice");
    setError("");
  }
  /** The invoice as a PDF, to WhatsApp or wherever the share sheet offers. */
  async function sendInvoice(invoice: Invoice) {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      const customer =
        data.customers.find((c) => c.id === invoice.customer_id) ??
        invoice.customer;
      const job = {
        blob: await invoicePdf({
          invoice,
          payments: invoicePayments,
          credits: invoiceCredits,
          logo: data.business.logo,
          mono,
        }),
        filename: safeFilename(
          `${invoice.number} ${invoice.customer.name}.pdf`,
        ),
        text: invoiceMessage({
          business: invoice.business,
          customer: invoice.customer.name,
          number: invoice.number,
          total: Number(invoice.total),
          balance: balance(invoice, invoicePayments, invoiceCredits),
          due: invoice.due_date,
        }),
        phone: customer.phone,
      };
      await finishSend(job);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  }
  /** A credit note as a PDF, the same way an invoice goes out. */
  async function sendCreditNote(note: CreditNote, invoice: Invoice) {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      const customer =
        data.customers.find((c) => c.id === invoice.customer_id) ??
        invoice.customer;
      await finishSend({
        blob: await creditNotePdf({
          note,
          invoice,
          payments: invoicePayments,
          credits: invoiceCredits,
          logo: data.business.logo,
          mono,
        }),
        filename: safeFilename(`${note.number} ${invoice.customer.name}.pdf`),
        text: creditNoteMessage({
          business: invoice.business,
          customer: invoice.customer.name,
          number: note.number,
          invoice: invoice.number,
          amount: note.amount,
          balance: balance(invoice, invoicePayments, invoiceCredits),
        }),
        phone: customer.phone,
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  }
  async function finishSend(job: NonNullable<typeof sendReady>) {
    setSendReady(null);
    try {
      const outcome = await sharePdf(job.blob, job.filename, job.text);
      if (outcome === "needs-tap") setSendReady(job);
      else if (outcome === "shared") setNotice("Invoice sent");
      else if (outcome === "downloaded") {
        // No share sheet here (a desktop browser): the PDF is downloaded, and
        // WhatsApp opens on the customer with the message ready to attach it.
        setNotice(`${job.filename} downloaded. Attach it in WhatsApp.`);
        openOutside(whatsappLink(job.phone, job.text));
      }
    } catch (e) {
      setError(errorText(e));
    }
  }
  /** The one way in to receiving money, optionally already on a customer. */
  function openReceive(customerId = "") {
    setSelected(null);
    setReceiveOpening(null);
    setReceiveCustomer(customerId);
    setError("");
    setModal("receive");
  }
  /** Money against what a customer owed before Opervia: a real payment. */
  async function recordOpeningPayment(payment: Payment) {
    return !!(await act(async () => {
      if (demo)
        setData((d) => ({
          ...d,
          // A second Enter before busy renders must not pay twice.
          payments: [...d.payments.filter((p) => p.id !== payment.id), payment],
        }));
      else {
        await api.recordPayment(payment);
        await sync();
      }
    }, "Payment received"));
  }
  function closeModal() {
    if (busy) return;
    setSendReady(null);
    setCreditOpen(false);
    setCreditView(null);
    setModal(null);
    setSelected(null);
    setReceiveOpening(null);
    setEditing(false);
    setCustomerEdit(undefined);
    setExpenseEdit(undefined);
    setPaymentOpen(false);
    setCustomerOverInvoice(false);
    setError("");
  }
  // Closes only the stacked customer dialog, leaving the invoice underneath intact.
  function closeStackedCustomer() {
    if (busy) return;
    setCustomerOverInvoice(false);
    setCustomerEdit(undefined);
    setError("");
  }
  async function logout() {
    clearRescuedDraft();
    if (demo) {
      setDemo(false);
      setData(emptyData());
      go("Overview");
      return;
    }
    deliberateSignOut.current = true;
    await act(async () => {
      const r = await api.supabase!.auth.signOut();
      if (r.error) throw r.error;
      setData(emptyData());
      go("Overview");
    }, "Signed out");
  }
  // Headline figures come from the server so they cover the whole workspace,
  // never just the page on screen. Demo computes the same shape in memory.
  const figures = demo ? summarise(data) : summary;
  const outstanding = roundMoney(
    (figures?.invoiceOutstanding ?? 0) + (figures?.openingOutstanding ?? 0),
  );
  const openingOwed = figures?.openingOutstanding ?? 0;
  const received = figures?.received ?? 0;
  const expenses = figures?.expenses ?? 0;

  // How many invoices the open customer has. Asked of the server, because
  // loadReference carries none: counting data.invoices in the browser returns
  // zero for everyone, which is what used to offer Delete on a customer with a
  // shelf of invoices. Null while it is still being fetched.
  // Whose books the lists below belong to. Part of every list query's key, so
  // signing in fetches afresh, and its scope, so one account's rows are never
  // shown under another's.
  const who = demo ? "demo" : (session?.user.id ?? "");
  const customerInvoices = useQuery(
    () =>
      demo
        ? Promise.resolve(invoiceCountFor(customerEdit!.id, data.invoices))
        : api.countCustomerInvoices(customerEdit!.id),
    JSON.stringify([
      who,
      "customer-invoices",
      customerEdit?.id,
      demo,
      dataVersion,
    ]),
    !!customerEdit,
    who,
  );
  const customerInvoiceCount = customerEdit ? customerInvoices.data : 0;
  // Invoices: one page, filtered and counted on the server.
  const invoiceQuery: InvoiceQuery = {
    status: filter,
    customer_id: invoiceCustomer || undefined,
    from: from || undefined,
    to: to || undefined,
    search: debouncedSearch || undefined,
    limit: PAGE,
    offset: invoiceOffset,
  };
  const invoicePage = useQuery(
    () =>
      demo
        ? Promise.resolve(queryInvoices(data, invoiceQuery))
        : api.listInvoices(invoiceQuery),
    JSON.stringify([who, invoiceQuery, demo, dataVersion, page === "Invoices"]),
    page === "Invoices" || page === "Overview",
    who,
  );
  // Overview shows the five most recent, unfiltered.
  const recentQuery: InvoiceQuery = { limit: 5, offset: 0 };
  const recentPage = useQuery(
    () =>
      demo
        ? Promise.resolve(queryInvoices(data, recentQuery))
        : api.listInvoices(recentQuery),
    JSON.stringify([who, "recent", demo, dataVersion]),
    page === "Overview" && (demo || !!session),
    who,
  );
  const expenseQuery: ExpenseQuery = {
    category: expenseCategory,
    from: from || undefined,
    to: to || undefined,
    search: debouncedSearch || undefined,
    limit: PAGE,
    offset: expenseOffset,
  };
  const expensePage = useQuery(
    () =>
      demo
        ? Promise.resolve(queryExpenses(data, expenseQuery))
        : api.listExpenses(expenseQuery),
    JSON.stringify([who, expenseQuery, demo, dataVersion]),
    page === "Expenses",
    who,
  );
  // Suggestions are a small, separate query: a filtered list is not expense history.
  // Tag the result with its account so cached suggestions never cross a sign-in.
  const recentExpenses = useQuery(
    async () => {
      const owner = session!.user.id;
      const result = await api.listExpenses({ limit: 12, offset: 0 });
      return { owner, rows: result.rows };
    },
    JSON.stringify([who, session?.user.id, dataVersion]),
    !!session && !demo && modal === "expense" && !expenseEdit,
    who,
  );
  // What the invoice form recalls units and prices from. data.invoices is
  // empty when signed in, so the most recent invoices are fetched instead.
  const recentInvoices = useQuery(
    async () => {
      const owner = session!.user.id;
      const result = await api.listInvoices({ limit: 200, offset: 0 });
      return { owner, rows: result.rows as Invoice[] };
    },
    JSON.stringify([who, "recent-invoices", session?.user.id, dataVersion]),
    !!session && !demo && modal === "invoice" && (!selected || editing),
    who,
  );
  const ledgerSelected = data.customers.find((c) => c.id === ledgerCustomer);
  // This month against last, for Home. From the server when signed in; a
  // server without period_summary() errors here, and Home keeps all-time.
  const periodQuery = useQuery(
    async () => {
      const now = monthSpan(today());
      const last = monthSpan(today(), -1);
      const label = (from: string) =>
        new Date(`${from}T12:00:00`).toLocaleDateString("en-GB", {
          month: "long",
        });
      const [a, b] = demo
        ? [
            summarisePeriod(data, now.from, now.to),
            summarisePeriod(data, last.from, last.to),
          ]
        : await Promise.all([
            api.periodSummary(now.from, now.to),
            api.periodSummary(last.from, last.to),
          ]);
      return {
        now: a,
        last: b,
        nowLabel: label(now.from),
        lastLabel: label(last.from),
      };
    },
    JSON.stringify([who, "period", demo, dataVersion, today()]),
    page === "Overview" && (demo || !!session),
    who,
  );
  // First run: the three things between a new account and a printed invoice.
  // Hidden in the demo, and for good once all three are done.
  const setupSteps = (() => {
    if (demo || !figures) return null;
    const steps = {
      business:
        !!data.business.name.trim() &&
        data.business.name !== defaultBusiness.name,
      customer: data.customers.length > 0,
      invoice: (figures.invoiceCount ?? 0) > 0,
    };
    return steps.business && steps.customer && steps.invoice ? null : steps;
  })();
  const ledgerQuery: LedgerQuery = {
    customer_id: ledgerCustomer || undefined,
    from: from || undefined,
    to: to || undefined,
    search: debouncedSearch || undefined,
    limit: LEDGER_PAGE,
    offset: ledgerOffset,
    mode: "account",
  };
  const ledgerPage = useQuery(
    () =>
      demo
        ? Promise.resolve(queryLedger(data, ledgerQuery))
        : api.listLedger(ledgerQuery),
    JSON.stringify([who, ledgerQuery, demo, dataVersion]),
    page === "Ledger",
    who,
  );
  const transactionsQuery: LedgerQuery = {
    mode: "cash",
    search: debouncedSearch || undefined,
    from: from || undefined,
    to: to || undefined,
    limit: LEDGER_PAGE,
    offset: ledgerOffset,
  };
  const transactionScope = demo ? "demo" : session?.user.id;
  const transactionsPage = useQuery(
    async () => ({
      scope: transactionScope,
      page: demo
        ? queryLedger(data, transactionsQuery)
        : await api.listLedger(transactionsQuery),
    }),
    JSON.stringify([
      who,
      transactionsQuery,
      demo,
      session?.user.id,
      dataVersion,
    ]),
    page === "Transactions",
    who,
  );
  const visibleTransactions =
    transactionsPage.data?.scope === transactionScope
      ? (transactionsPage.data?.page ?? null)
      : null;
  const balanceQuery = useQuery(
    () =>
      demo
        ? Promise.resolve(
            Object.fromEntries(
              data.customers.map((c) => [
                c.id,
                roundMoney(
                  data.invoices
                    .filter((i) => !i.voided && i.customer_id === c.id)
                    .reduce((s, i) => s + balance(i, data.payments), 0) +
                    openingOutstanding(c.id, data),
                ),
              ]),
            ),
          )
        : api.loadCustomerBalances(),
    JSON.stringify([who, "balances", demo, dataVersion]),
    page === "Customers",
    who,
  );
  const customerBalances = balanceQuery.data ?? {};
  // data.payments is empty when signed in, so opening payments are fetched for
  // the customer cards' "owed from before Opervia" note.
  const openingPaymentsAll = useQuery(
    () => (demo ? Promise.resolve(data.payments) : api.getOpeningPayments()),
    JSON.stringify([who, "opening-payments", demo, dataVersion]),
    page === "Customers" || modal === "receive",
    who,
  );
  /** What each customer still owes from before Opervia, once known. */
  // Who's late: every overdue invoice, aged and grouped by customer. Fetched in
  // full, because a page of them would understate what is owed.
  const lateQuery = useQuery(
    async () =>
      demo
        ? queryInvoices(data, { status: "Overdue", limit: 100000 }).rows
        : allMatching((limit, offset) =>
            api.listInvoices({ status: "Overdue", limit, offset }),
          ),
    JSON.stringify([who, "late", demo, dataVersion]),
    page === "Late",
    who,
  );
  const lateRows = lateQuery.data
    ? groupLate(lateQuery.data as InvoiceRow[], data.customers)
    : null;
  const openingOwedAll = openingPaymentsAll.data
    ? data.openings.map((o) => ({
        opening: o,
        customer: data.customers.find((c) => c.id === o.customer_id),
        owed: openingOutstanding(o.customer_id, {
          ...data,
          payments: openingPaymentsAll.data!,
        }),
      }))
    : null;
  const currentInvoice = selected
    ? ((invoicePage.data?.rows.find((i) => i.id === selected.id) ??
        selected) as Invoice)
    : undefined;
  // The subject is what is being looked at; the key also changes after every
  // write. A reload of the same subject keeps its payments on screen rather
  // than blanking the whole view, and only the first load shows "Loading".
  const invoiceSubject = JSON.stringify([transactionScope, selected?.id]);
  const invoiceKey = JSON.stringify([invoiceSubject, dataVersion]);
  const invoicePaymentQuery = useQuery(
    async () => {
      const [payments, credits] = await Promise.all([
        api.getPayments(selected!.id),
        // Before the credit-notes migration is run the table does not exist.
        // The invoice still opens; credit notes are simply not offered.
        api.getCreditNotes(selected!.id).catch(() => null),
      ]);
      return { subject: invoiceSubject, payments, credits };
    },
    invoiceKey,
    !!selected &&
      !demo &&
      !!session &&
      (modal === "invoice" || modal === "receive"),
    who,
  );
  const invoicePayments = demo
    ? data.payments
    : invoicePaymentQuery.data?.subject === invoiceSubject
      ? invoicePaymentQuery.data.payments
      : [];
  const invoiceCredits: CreditNote[] = demo
    ? (data.creditNotes ?? [])
    : invoicePaymentQuery.data?.subject === invoiceSubject
      ? (invoicePaymentQuery.data.credits ?? [])
      : [];
  /** False only while the server has no credit_notes table yet. */
  const creditNotesAvailable =
    demo || invoicePaymentQuery.data?.credits !== null;
  const invoicePaymentsReady =
    demo ||
    (invoicePaymentQuery.data?.subject === invoiceSubject &&
      !invoicePaymentQuery.error);
  /** Payments on screen may be a write behind until the reload lands. */
  const invoicePaymentsStale = !demo && invoicePaymentQuery.loading;
  const openingSubject = JSON.stringify([
    transactionScope,
    ledgerCustomer,
    customerEdit?.id,
  ]);
  const openingKey = JSON.stringify([openingSubject, dataVersion]);
  const openingCustomerId = customerEdit?.id || ledgerCustomer;
  const openingPaymentQuery = useQuery(
    async () => ({
      subject: openingSubject,
      payments: await api.getPayments(openingCustomerId, true),
    }),
    openingKey,
    !!openingCustomerId && !demo && !!session && modal === "customer",
    who,
  );
  const openingPaymentsReady =
    demo ||
    (openingPaymentQuery.data?.subject === openingSubject &&
      !openingPaymentQuery.error);
  const openingPaymentsStale = !demo && openingPaymentQuery.loading;
  const openingData = {
    ...data,
    payments: demo
      ? data.payments
      : openingPaymentQuery.data?.subject === openingSubject
        ? openingPaymentQuery.data.payments
        : [],
  };
  function openTransaction(row: LedgerRow) {
    setTransactionRow(row);
    setTransactionDetail(null);
    setTransactionError("");
    setModal("transaction");
  }
  useEffect(() => {
    if (modal !== "transaction" || !transactionRow) return;
    let cancelled = false;
    const row = transactionRow;
    void (async () => {
      if (row.type === "Expense") {
        const expense = demo
          ? data.expenses.find((e) => e.id === row.id)
          : await api.getExpense(row.id);
        if (cancelled) return;
        if (!expense)
          throw new Error(
            "This expense is no longer available. Refresh transactions and try again.",
          );
        setExpenseEdit(expense);
        setModal("expense");
      } else {
        const payment = demo
          ? data.payments.find((p) => p.id === row.id)
          : await api.getPayment(row.id);
        if (cancelled) return;
        if (!payment)
          throw new Error(
            "This payment is no longer available. Refresh transactions and try again.",
          );
        if (payment.invoice_id) {
          const invoice = demo
            ? data.invoices.find((i) => i.id === payment.invoice_id)
            : await api.getInvoice(payment.invoice_id);
          if (cancelled) return;
          if (!invoice) throw new Error("The invoice could not be found.");
          openInvoice(invoice);
        } else setTransactionDetail(payment);
      }
    })().catch((e) => {
      if (!cancelled) setTransactionError(errorText(e));
    });
    return () => {
      cancelled = true;
    };
  }, [modal, transactionRow, transactionScope]);
  const openInvoice = (i: Invoice) => {
    setSelected(i);
    setPaymentOpen(false);
    setCreditOpen(false);
    setCreditView(null);
    setEditing(false);
    setModal("invoice");
  };
  if (authLoading)
    return (
      <div className="loading-screen">
        <img
          src="/favicon.svg?v=2"
          width="52"
          height="52"
          alt=""
          aria-hidden="true"
        />
        <p>Opening Opervia…</p>
      </div>
    );
  if ((!session && !demo) || recovery)
    return (
      <Auth
        onDemo={() => {
          setDemo(true);
          setData(makeDemo());
          setError("");
          // The sign-in page is long; the workspace starts at its top.
          window.scrollTo({ top: 0 });
        }}
        recovery={recovery}
        sessionEnded={sessionEnded}
        onRecovered={() => setRecovery(false)}
      />
    );
  return (
    <div className="app-shell">
      <Sidebar
        data={data}
        invoiceCount={figures?.invoiceCount ?? 0}
        page={page}
        demo={demo}
        go={go}
        logout={logout}
      />
      <div className="app-main">
        <Topbar
          page={page}
          business={data.business.name}
          scrolled={scrolled}
          demo={demo}
          email={session?.user.email}
          theme={theme}
          onTheme={setTheme}
          go={go}
          logout={logout}
        />
        {!demo && !online && (
          <div className="offline-banner" role="status">
            No connection. You can keep filling in forms; anything that fails to
            save will go through by itself when the signal is back.
          </div>
        )}
        {demo && (
          <div className="demo-banner">
            <span className="demo-long">
              You’re exploring sample data. Changes last until you leave this
              demo.
            </span>
            <span className="demo-short">
              Demo · sample data, nothing saved
            </span>
            <button onClick={logout}>
              Exit demo <ArrowRight size={13} />
            </button>
          </div>
        )}
        <main className={`content page-${page.toLowerCase()}`}>
          <div className="page-heading">
            <div>
              <h1>
                {page === "Overview"
                  ? "A clearer picture."
                  : page === "Ledger"
                    ? ledgerSelected
                      ? ledgerSelected.name
                      : "Customer balances."
                    : page === "Transactions"
                      ? "Money."
                      : page === "Late"
                        ? "Who's late."
                        : page === "Settings"
                          ? "Your business."
                          : `${page}.`}
              </h1>
              <p>
                {page === "Ledger" && ledgerSelected
                  ? "Everything this customer has been billed and has paid."
                  : {
                      Overview: "Who owes you, what came in, what went out.",
                      Invoices: "Every invoice, and what is still owed on it.",
                      Transactions:
                        "Every payment in and expense out, by date.",
                      Ledger: "What each customer owes, entry by entry.",
                      Late: "Overdue invoices, oldest first. Remind in one tap.",
                      Customers: "The people you invoice, and what they owe.",
                      Expenses: "What the business spends, by category.",
                      Settings: "Your details, printed on every invoice.",
                    }[page]}
              </p>
            </div>
            <div className="heading-actions">
              {page === "Overview" || page === "Invoices" ? (
                <>
                  <button
                    className="btn secondary"
                    onClick={() => setModal("blank")}
                  >
                    <Printer size={16} />
                    <span className="btn-label">Blank invoice</span>
                  </button>
                  <button className="btn primary" onClick={openNew}>
                    <Plus size={18} />
                    New invoice
                  </button>
                </>
              ) : page === "Customers" ? (
                <button
                  className="btn primary"
                  onClick={() => setModal("customer")}
                >
                  <Plus size={18} />
                  Add customer
                </button>
              ) : page === "Expenses" ? (
                <button
                  className="btn primary"
                  onClick={() => setModal("expense")}
                >
                  <Plus size={18} />
                  Add expense
                </button>
              ) : page === "Ledger" || page === "Transactions" ? (
                <button
                  className="btn secondary"
                  disabled={
                    page === "Transactions" &&
                    (transactionsPage.loading ||
                      !!transactionsPage.error ||
                      !visibleTransactions)
                  }
                  onClick={() =>
                    void (async () => {
                      const rows = await allMatching((limit, offset) => {
                        const q = {
                          ...(page === "Transactions"
                            ? transactionsQuery
                            : ledgerQuery),
                          limit,
                          offset,
                        };
                        return demo
                          ? Promise.resolve(queryLedger(data, q))
                          : api.listLedger(q);
                      });
                      await exportCsv(
                        page === "Transactions"
                          ? "opervia-transactions.csv"
                          : "opervia-ledger.csv",
                        [
                          [
                            "Date",
                            "Reference",
                            "Details",
                            "Type",
                            page === "Transactions"
                              ? "Expense MUR"
                              : "Debit MUR",
                            page === "Transactions"
                              ? "Income MUR"
                              : "Credit MUR",
                            page === "Transactions"
                              ? "Net cash MUR"
                              : "Balance MUR",
                          ],
                          ...rows.map((r) => [
                            r.date,
                            r.label,
                            r.detail,
                            r.type,
                            r.debit,
                            r.credit,
                            r.balance,
                          ]),
                        ],
                      );
                    })().catch((e) => setError(errorText(e)))
                  }
                >
                  <Download size={16} />
                  <span className="btn-label">Export CSV</span>
                </button>
              ) : null}
            </div>
          </div>
          <SectionTabs
            page={page}
            onSelect={(p) => {
              // Balances open on everyone; a customer's own account is reached
              // from their row in the list.
              if (p === "Ledger") setLedgerCustomer("");
              go(p);
            }}
          />
          {error && (
            <div className="error page-error" role="alert">
              {error}
              {!demo && (
                <button className="text-button" onClick={refresh}>
                  Retry loading
                </button>
              )}
            </div>
          )}
          {notice && (
            <div className="toast" role="status">
              <Check size={17} />
              {notice}
            </div>
          )}
          {loading ? (
            <div className="empty">
              <RefreshCw className="spin" />
              <p>Loading your workspace…</p>
            </div>
          ) : (
            <>
              {page === "Overview" && (
                <Overview
                  demo={demo}
                  setup={setupSteps}
                  period={periodQuery.error ? null : periodQuery.data}
                  totals={figures}
                  recent={recentPage.data?.rows ?? []}
                  loading={recentPage.loading}
                  outstanding={outstanding}
                  openingOwed={openingOwed}
                  received={received}
                  expenses={expenses}
                  go={go}
                  openNew={openNew}
                  onBlank={() => setModal("blank")}
                  onOpenInvoice={openInvoice}
                  onAddCustomer={() => setModal("customer")}
                  onReceivePayment={() => {
                    openReceive();
                  }}
                  onAddExpense={() => setModal("expense")}
                  onReviewOverdue={() => go("Late")}
                />
              )}
              {page === "Invoices" && (
                <Invoices
                  page={invoicePage.data}
                  loading={invoicePage.loading}
                  customers={data.customers}
                  filter={filter}
                  setFilter={setFilter}
                  customerId={invoiceCustomer}
                  setCustomerId={setInvoiceCustomer}
                  search={search}
                  setSearch={setSearch}
                  from={from}
                  to={to}
                  setRange={(f, t) => {
                    setFrom(f);
                    setTo(t);
                  }}
                  onClearFilters={clearFilters}
                  limit={PAGE}
                  offset={invoiceOffset}
                  setOffset={setInvoiceOffset}
                  onOpen={openInvoice}
                  onNew={openNew}
                />
              )}
              {page === "Ledger" && (
                <Ledger
                  page={ledgerPage.data}
                  loading={ledgerPage.loading}
                  limit={LEDGER_PAGE}
                  offset={ledgerOffset}
                  setOffset={setLedgerOffset}
                  from={from}
                  to={to}
                  setRange={(f, t) => {
                    setFrom(f);
                    setTo(t);
                  }}
                  search={search}
                  setSearch={setSearch}
                  onPrintStatement={openStatement}
                  customers={data.customers}
                  ledgerCustomer={ledgerCustomer}
                  setLedgerCustomer={setLedgerCustomer}
                  onReceive={(customerId) => openReceive(customerId)}
                  onNewInvoice={(customerId) => {
                    openNew();
                    setPresetCustomer(customerId);
                  }}
                  onEditCustomer={(c) => {
                    setCustomerEdit(c);
                    setModal("customer");
                  }}
                />
              )}
              {page === "Transactions" && (
                <Transactions
                  page={visibleTransactions}
                  loading={transactionsPage.loading}
                  error={transactionsPage.error}
                  onRetry={transactionsPage.reload}
                  limit={LEDGER_PAGE}
                  offset={ledgerOffset}
                  setOffset={setLedgerOffset}
                  search={search}
                  setSearch={setSearch}
                  from={from}
                  to={to}
                  setRange={(f, t) => {
                    setFrom(f);
                    setTo(t);
                  }}
                  onReceivePayment={() => {
                    openReceive();
                  }}
                  onOpen={(row) => void openTransaction(row)}
                  onAddExpense={() => setModal("expense")}
                />
              )}
              {page === "Late" && (
                <Late
                  rows={lateRows}
                  loading={lateQuery.loading}
                  error={lateQuery.error}
                  onRetry={lateQuery.reload}
                  openingOwed={openingOwed}
                  onOpenAccount={(customerId) => {
                    go("Ledger");
                    setLedgerCustomer(customerId);
                  }}
                  onRemind={(row) =>
                    openOutside(
                      whatsappLink(
                        row.customer.phone,
                        reminderMessage({
                          business: data.business,
                          customer: row.customer.name,
                          invoices: row.invoices,
                        }),
                      ),
                    )
                  }
                  onCall={(phone) => openOutside(telLink(phone))}
                  onEditCustomer={(c) => {
                    setCustomerEdit(c);
                    setModal("customer");
                  }}
                />
              )}
              {page === "Customers" && (
                <Customers
                  customers={data.customers}
                  balances={customerBalances}
                  openings={Object.fromEntries(
                    (openingOwedAll ?? []).map((o) => [
                      o.opening.customer_id,
                      o.owed,
                    ]),
                  )}
                  search={search}
                  setSearch={setSearch}
                  onOpen={(c) => {
                    // A customer opens as their account: what they owe and why.
                    go("Ledger");
                    setLedgerCustomer(c.id);
                  }}
                />
              )}
              {page === "Expenses" && (
                <Expenses
                  page={expensePage.data}
                  loading={expensePage.loading}
                  allTotal={expenses}
                  category={expenseCategory}
                  setCategory={setExpenseCategory}
                  search={search}
                  setSearch={setSearch}
                  from={from}
                  to={to}
                  setRange={(f, t) => {
                    setFrom(f);
                    setTo(t);
                  }}
                  onClearFilters={clearFilters}
                  limit={PAGE}
                  offset={expenseOffset}
                  setOffset={setExpenseOffset}
                  onOpen={(e) => {
                    setExpenseEdit(e);
                    setModal("expense");
                    setError("");
                  }}
                  onExport={() =>
                    void (async () => {
                      const rows = await allMatching((limit, offset) => {
                        const q = { ...expenseQuery, limit, offset };
                        return demo
                          ? Promise.resolve(queryExpenses(data, q))
                          : api.listExpenses(q);
                      });
                      await exportCsv("opervia-expenses.csv", [
                        [
                          "Date",
                          "Description",
                          "Details",
                          "Category",
                          "Amount MUR",
                        ],
                        ...rows.map((e) => [
                          e.date,
                          e.description,
                          e.note ?? "",
                          e.category,
                          e.amount,
                        ]),
                      ]);
                    })()
                  }
                />
              )}
              {page === "Settings" && (
                <BusinessForm
                  onDirtyChange={setSettingsDirty}
                  theme={theme}
                  onTheme={setTheme}
                  business={data.business}
                  busy={busy}
                  demo={demo}
                  email={session?.user.email}
                  onSave={async (business) => {
                    await act(async () => {
                      if (demo) setData((d) => ({ ...d, business }));
                      else {
                        await api.saveBusiness(business);
                        await sync();
                      }
                    }, "Business details saved");
                  }}
                />
              )}
            </>
          )}
        </main>
        <footer className="app-footer">
          <img
            className="footer-mark"
            src="/favicon.svg?v=2"
            width="22"
            height="22"
            alt=""
            aria-hidden="true"
          />
          <span>opervia</span> Your business, in balance.
        </footer>
      </div>
      {/* Mobile navigation. Five daily destinations in the thumb zone, one tap
          each; Settings and sign-out live in the topbar. Hidden above 760px,
          where the sidebar is the navigation. */}
      <BottomNav
        page={page}
        invoiceCount={figures?.invoiceCount ?? 0}
        go={go}
      />
      <button
        type="button"
        className={`fab ${scrolled ? "fab-in" : ""}`}
        onClick={openNew}
        aria-label="Create an invoice"
        aria-hidden={!scrolled}
        tabIndex={scrolled ? 0 : -1}
      >
        <Plus size={26} strokeWidth={2.2} />
      </button>
      {(modal === "customer" || customerOverInvoice) && (
        <ModalShell
          title={customerEdit ? "Customer details" : "A new connection"}
          suspended={!!confirming}
          onClose={customerOverInvoice ? closeStackedCustomer : closeModal}
        >
          {customerEdit &&
          openingFor(customerEdit.id, data) &&
          !openingPaymentsReady ? (
            <div className="form-body" role="status">
              {openingPaymentQuery.error || "Loading opening balance..."}
              {openingPaymentQuery.error && (
                <button
                  className="btn secondary"
                  onClick={openingPaymentQuery.reload}
                >
                  Retry opening payments
                </button>
              )}
            </div>
          ) : (
            <CustomerForm
              customer={customerEdit}
              busy={busy || openingPaymentsStale}
              invoiceCount={customerInvoiceCount ?? 0}
              onDelete={
                // Never offered before the count is in: an affordance that fails
                // on tapping is worse than one that appears a moment late.
                customerEdit &&
                customerInvoiceCount !== null &&
                canDeleteCustomer(customerEdit.id, data, customerInvoiceCount)
                  ? () =>
                      setConfirming({
                        kind: "customer",
                        customer: customerEdit,
                      })
                  : undefined
              }
              opening={
                customerEdit ? openingFor(customerEdit.id, data) : undefined
              }
              openingSettled={
                customerEdit
                  ? openingPaid(customerEdit.id, openingData.payments)
                  : 0
              }
              onSave={async (customer, owed) => {
                const ok = await act(async () => {
                  if (demo) {
                    setData((d) => ({
                      ...d,
                      customers: [
                        ...d.customers.filter((c) => c.id !== customer.id),
                        customer,
                      ],
                      openings: [
                        ...d.openings.filter(
                          (o) => o.customer_id !== customer.id,
                        ),
                        ...(owed.amount > 0
                          ? [{ ...owed, customer_id: customer.id }]
                          : []),
                      ],
                    }));
                  } else {
                    // The customer must exist before an opening balance can
                    // reference it, so these run in order, not in parallel.
                    await api.saveCustomer(customer);
                    const existing = openingFor(customer.id, data);
                    if (owed.amount > 0 || existing)
                      await api.saveOpeningBalance({
                        customer_id: customer.id,
                        ...owed,
                      });
                    await sync();
                  }
                }, "Customer saved");
                if (!ok) return;
                if (customerOverInvoice) {
                  // Hand the new customer straight back to the waiting invoice.
                  setPresetCustomer(customer.id);
                  closeStackedCustomer();
                } else closeModal();
              }}
            />
          )}
          {error && (
            <WriteError
              error={error}
              canRetry={canRetry}
              waiting={waitingForSignal}
              busy={busy}
              onRetry={retryWrite}
              safe="Trying again will not create a second customer."
            />
          )}
        </ModalShell>
      )}
      {modal === "receive" && (
        <ModalShell title="Receive payment" onClose={closeModal}>
          {receiveOpening ? (
            (() => {
              const row = openingOwedAll?.find(
                (o) => o.opening.customer_id === receiveOpening,
              );
              return (
                <div className="receive-detail">
                  <div className="receive-context">
                    <span className="eyebrow">OPENING BALANCE</span>
                    <h3>{row?.customer?.name ?? "Customer"}</h3>
                    {row && <p>Owed since {dateLabel(row.opening.date)}</p>}
                    <button
                      type="button"
                      className="text-button"
                      disabled={busy}
                      onClick={() => {
                        setReceiveOpening(null);
                        setError("");
                      }}
                    >
                      <ArrowLeft size={15} />
                      Choose something else
                    </button>
                  </div>
                  {!row ? (
                    <div className="form-body" role="status">
                      {openingPaymentsAll.error || "Checking the balance..."}
                    </div>
                  ) : row.owed > 0 ? (
                    <OpeningPaymentForm
                      key={row.opening.customer_id}
                      inline
                      customerId={row.opening.customer_id}
                      customerName={row.customer?.name ?? "This customer"}
                      owed={row.owed}
                      openingDate={row.opening.date}
                      busy={busy || openingPaymentsAll.loading}
                      onSave={async (payment) => {
                        const ok = await recordOpeningPayment(payment);
                        if (ok) closeModal();
                        return ok;
                      }}
                    />
                  ) : (
                    <p className="form-body">This balance is fully paid.</p>
                  )}
                </div>
              );
            })()
          ) : !selected ? (
            <ReceivePayment
              data={data}
              demo={demo}
              initialCustomer={receiveCustomer}
              openings={(openingOwedAll ?? [])
                .filter((o) => o.owed > 0 && o.customer)
                .map((o) => ({
                  customer: o.customer!,
                  owed: o.owed,
                  date: o.opening.date,
                }))}
              onChoose={setSelected}
              onChooseOpening={setReceiveOpening}
            />
          ) : !invoicePaymentsReady ? (
            <div className="form-body" role="status">
              {invoicePaymentQuery.error ||
                "Checking the outstanding balance..."}
              {invoicePaymentQuery.error && (
                <button
                  className="btn secondary"
                  onClick={invoicePaymentQuery.reload}
                >
                  Retry payment history
                </button>
              )}
            </div>
          ) : (
            <div className="receive-detail">
              <div className="receive-context">
                <span className="eyebrow">{selected.number}</span>
                <h3>{selected.customer.name}</h3>
                <p>{dateLabel(selected.date)}</p>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => {
                    setSelected(null);
                    setError("");
                  }}
                >
                  <ArrowLeft size={15} />
                  Choose another invoice
                </button>
              </div>
              {balance(selected, invoicePayments, invoiceCredits) > 0 &&
              !selected.voided ? (
                <PaymentForm
                  invoice={selected}
                  payments={invoicePayments}
                  credits={invoiceCredits}
                  busy={busy || invoicePaymentsStale}
                  onSave={async (payment) => {
                    const ok = await act(async () => {
                      if (
                        payment.amount <= 0 ||
                        payment.amount >
                          balance(selected, invoicePayments, invoiceCredits)
                      )
                        throw new Error(
                          "Enter an amount up to the outstanding balance.",
                        );
                      if (demo)
                        setData((d) => ({
                          ...d,
                          payments: [
                            ...d.payments.filter((p) => p.id !== payment.id),
                            payment,
                          ],
                        }));
                      else {
                        await api.recordPayment(payment);
                        await sync();
                      }
                    }, "Payment received");
                    if (ok) closeModal();
                  }}
                />
              ) : (
                <p className="form-body">
                  This invoice has no outstanding balance.
                </p>
              )}
              {error && (
                <WriteError
                  error={error}
                  canRetry={canRetry}
                  waiting={waitingForSignal}
                  busy={busy}
                  onRetry={async () => {
                    if (await retryWrite()) closeModal();
                  }}
                  safe="Trying again will not record the payment twice."
                />
              )}
            </div>
          )}
        </ModalShell>
      )}
      {modal === "transaction" && (
        <ModalShell
          title={
            transactionRow?.type === "Expense"
              ? "Expense details"
              : "Payment details"
          }
          onClose={closeModal}
        >
          <div className="form-body">
            {transactionError ? (
              <div className="error" role="alert">
                {transactionError}
                <button
                  className="btn secondary"
                  onClick={() =>
                    transactionRow && openTransaction({ ...transactionRow })
                  }
                >
                  Try again
                </button>
              </div>
            ) : !transactionDetail ? (
              <p role="status">Opening transaction...</p>
            ) : (
              <>
                <span className="eyebrow">OPENING BALANCE PAYMENT</span>
                <h3>
                  {data.customers.find(
                    (c) => c.id === transactionDetail.customer_id,
                  )?.name ?? "Customer payment"}
                </h3>
                <p className="received-amount">
                  {money(transactionDetail.amount)}
                </p>
                <p>
                  {dateLabel(transactionDetail.date)} ·{" "}
                  {transactionDetail.method}
                </p>
                {transactionDetail.reference && (
                  <p>{transactionDetail.reference}</p>
                )}
                <button
                  className="btn secondary"
                  onClick={() => {
                    const id = transactionDetail.customer_id;
                    closeModal();
                    go("Ledger");
                    setLedgerCustomer(id ?? "");
                  }}
                >
                  View customer balance
                </button>
              </>
            )}
          </div>
        </ModalShell>
      )}
      {modal === "expense" && (
        <ModalShell
          title={expenseEdit ? "Edit this expense" : "Record an expense"}
          suspended={!!confirming}
          onClose={closeModal}
        >
          {!expenseEdit && !expenseDraftState.ready ? (
            <p className="form-body" role="status">
              Recovering your expense draft...
            </p>
          ) : (
            <ExpenseForm
              expense={expenseEdit}
              draft={expenseDraft}
              onDraftChange={setExpenseDraft}
              draftStatus={
                expenseDraftState.error ||
                (demo
                  ? "Demo drafts last until you exit or reload."
                  : expenseDraftState.saving
                    ? "Saving draft on this device..."
                    : expenseDraft.length
                      ? "Draft saved on this device. You can close the app and return later."
                      : "Unfinished entries are saved on this device as you type.")
              }
              recent={
                demo
                  ? [...data.expenses].reverse()
                  : recentExpenses.data?.owner === session?.user.id
                    ? recentExpenses.data?.rows
                    : []
              }
              busy={busy}
              onDelete={
                expenseEdit
                  ? () =>
                      setConfirming({ kind: "expense", expense: expenseEdit })
                  : undefined
              }
              onSave={async (expenses, keepOpen) => {
                const ok = await act(
                  async () => {
                    if (demo)
                      setData((d) => ({
                        ...d,
                        expenses: expenseEdit
                          ? [
                              ...d.expenses.filter(
                                (x) => !expenses.some((e) => e.id === x.id),
                              ),
                              ...expenses,
                            ]
                          : [
                              ...d.expenses,
                              ...expenses.filter(
                                (e) => !d.expenses.some((x) => x.id === e.id),
                              ),
                            ],
                      }));
                    else {
                      await api.saveExpenses(expenses, {
                        replace: !!expenseEdit,
                      });
                      await sync();
                    }
                  },
                  expenseEdit
                    ? "Expense updated"
                    : expenses.length === 1
                      ? "Expense recorded"
                      : `${expenses.length} expenses recorded`,
                );
                if (ok) {
                  if (!expenseEdit) setExpenseDraft([]);
                  if (!keepOpen) closeModal();
                }
                return !!ok;
              }}
            />
          )}
          {error && (
            <WriteError
              error={error}
              canRetry={canRetry}
              waiting={waitingForSignal}
              busy={busy}
              onRetry={async () => {
                if (await retryWrite()) {
                  if (!expenseEdit) setExpenseDraft([]);
                  closeModal();
                }
              }}
              safe="Trying again will not record these expenses twice."
            />
          )}
        </ModalShell>
      )}
      {modal === "blank" && (
        <ModalShell title="Blank invoice sheet" wide onClose={closeModal}>
          <div className="print-toolbar">
            <p>
              Print an empty sheet to fill in by hand. No ledger entry is
              created.
            </p>
            <div className="button-row">
              <InkToggle mono={mono} onChange={changeMono} />
              <button
                type="button"
                className="btn primary"
                onClick={() => void print("Blank invoice sheet")}
              >
                <Printer size={17} />
                Print / Save PDF
              </button>
            </div>
          </div>
          <div className="print-area">
            <InvoicePrint
              business={data.business}
              payments={[]}
              blank
              mono={mono}
            />
          </div>
        </ModalShell>
      )}
      {modal === "statement" && statement && (
        <ModalShell
          title={`Statement · ${statement.customer.name}`}
          wide
          onClose={closeModal}
        >
          <div className="print-toolbar">
            <p>
              Every entry on this customer's account
              {statement.from || statement.to
                ? " for the dates filtered"
                : " to date"}
              . Nothing is recorded by printing it.
            </p>
            <div className="button-row">
              <InkToggle mono={mono} onChange={changeMono} />
              <button
                type="button"
                className="btn primary"
                onClick={() =>
                  void print(`Statement for ${statement.customer.name}`)
                }
              >
                <Printer size={17} />
                Print / Save PDF
              </button>
            </div>
          </div>
          <div className="print-area">
            <StatementPrint
              business={data.business}
              customer={statement.customer}
              rows={statement.rows}
              debits={statement.debits}
              credits={statement.credits}
              closing={statement.closing}
              from={statement.from}
              to={statement.to}
              mono={mono}
            />
          </div>
        </ModalShell>
      )}
      {modal === "invoice" && (
        <ModalShell
          title={
            selected
              ? editing
                ? `Correct ${selected.number}`
                : `${selected.number} · ${selected.customer.name}`
              : "Create an invoice"
          }
          wide
          suspended={customerOverInvoice || !!confirming}
          onClose={closeModal}
        >
          {currentInvoice && !editing && !invoicePaymentsReady ? (
            <div className="form-body" role="status">
              {invoicePaymentQuery.error || "Loading payment history..."}
              {invoicePaymentQuery.error && (
                <button
                  className="btn secondary"
                  onClick={invoicePaymentQuery.reload}
                >
                  Retry payment history
                </button>
              )}
            </div>
          ) : currentInvoice && !editing ? (
            <>
              <div className="print-toolbar">
                <span
                  className={`badge ${status(currentInvoice, invoicePayments, invoiceCredits).toLowerCase()}`}
                >
                  {status(currentInvoice, invoicePayments, invoiceCredits)}
                </span>
                <div className="button-row">
                  {!currentInvoice.voided &&
                    balance(currentInvoice, invoicePayments, invoiceCredits) >
                      0 && (
                      <button
                        type="button"
                        className="btn primary"
                        aria-expanded={paymentOpen}
                        aria-controls="payment-form"
                        onClick={() => setPaymentOpen((v) => !v)}
                      >
                        <Plus size={16} />
                        {paymentOpen ? "Close payment" : "Record payment"}
                      </button>
                    )}
                  {sendReady ? (
                    <button
                      type="button"
                      className="btn secondary send-btn is-ready"
                      onClick={() => void finishSend(sendReady)}
                    >
                      <Send size={16} />
                      PDF ready: tap to send
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn secondary send-btn"
                      disabled={sending}
                      aria-busy={sending}
                      onClick={() => void sendInvoice(currentInvoice)}
                    >
                      <Send size={16} />
                      {sending ? "Preparing PDF…" : "Send on WhatsApp"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => void print(currentInvoice.number)}
                  >
                    <Printer size={16} />
                    Print / Save PDF
                  </button>
                  <InkToggle mono={mono} onChange={changeMono} />
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => invoiceAgain(currentInvoice)}
                  >
                    <Copy size={16} />
                    Invoice again
                  </button>
                  {canEditInvoice(
                    currentInvoice,
                    invoicePayments,
                    invoiceCredits,
                  ) && (
                    <button
                      type="button"
                      className="btn secondary"
                      disabled={busy}
                      onClick={() => {
                        setError("");
                        setPaymentOpen(false);
                        setEditing(true);
                      }}
                    >
                      <Pencil size={16} />
                      Edit
                    </button>
                  )}
                  {creditNotesAvailable &&
                    !currentInvoice.voided &&
                    !canEditInvoice(
                      currentInvoice,
                      invoicePayments,
                      invoiceCredits,
                    ) &&
                    balance(currentInvoice, invoicePayments, invoiceCredits) >
                      0 && (
                      <button
                        type="button"
                        className="btn secondary"
                        aria-expanded={creditOpen}
                        aria-controls="credit-form"
                        disabled={busy}
                        onClick={() => {
                          setCreditOpen((v) => !v);
                          setPaymentOpen(false);
                          setError("");
                        }}
                      >
                        <FileMinus size={16} />
                        {creditOpen ? "Close credit note" : "Credit note"}
                      </button>
                    )}
                  {!currentInvoice.voided &&
                    paid(currentInvoice, invoicePayments) === 0 &&
                    !invoiceCredits.some(
                      (c) => c.invoice_id === currentInvoice.id,
                    ) && (
                      <button
                        className="btn danger"
                        disabled={busy}
                        onClick={() =>
                          setConfirming({
                            kind: "void",
                            invoice: currentInvoice,
                          })
                        }
                      >
                        Void
                      </button>
                    )}
                  {canDeleteInvoice(
                    currentInvoice,
                    invoicePayments,
                    invoiceCredits,
                  ) && (
                    <button
                      className="btn danger"
                      disabled={busy}
                      onClick={() =>
                        setConfirming({
                          kind: "deleteInvoice",
                          invoice: currentInvoice,
                        })
                      }
                    >
                      <Trash2 size={16} />
                      Delete
                    </button>
                  )}
                </div>
              </div>
              {paymentOpen && (
                <PaymentForm
                  invoice={currentInvoice}
                  payments={invoicePayments}
                  credits={invoiceCredits}
                  busy={busy || invoicePaymentsStale}
                  onSave={async (payment) => {
                    const ok = await act(async () => {
                      if (
                        payment.amount <= 0 ||
                        payment.amount >
                          balance(
                            currentInvoice,
                            invoicePayments,
                            invoiceCredits,
                          )
                      )
                        throw new Error(
                          "Payment must be positive and no greater than the balance.",
                        );
                      if (demo)
                        setData((d) => ({
                          ...d,
                          // A second Enter before busy renders must not pay twice.
                          payments: [
                            ...d.payments.filter((p) => p.id !== payment.id),
                            payment,
                          ],
                        }));
                      else {
                        await api.recordPayment(payment);
                        await sync();
                      }
                    }, "Payment recorded");
                    if (ok) setPaymentOpen(false);
                  }}
                />
              )}
              {error && (
                <WriteError
                  error={error}
                  canRetry={canRetry}
                  waiting={waitingForSignal}
                  busy={busy}
                  onRetry={retryWrite}
                  safe="Trying again will not record the payment twice."
                />
              )}
              {creditOpen && (
                <CreditNoteForm
                  invoice={currentInvoice}
                  owed={balance(
                    currentInvoice,
                    invoicePayments,
                    invoiceCredits,
                  )}
                  busy={busy || invoicePaymentsStale}
                  onSave={async (note) => {
                    const owed = balance(
                      currentInvoice,
                      invoicePayments,
                      invoiceCredits,
                    );
                    const ok = await act(async () => {
                      if (note.amount <= 0 || note.amount > owed)
                        throw new Error(
                          "A credit note cannot be more than what is still owed.",
                        );
                      if (!note.reason)
                        throw new Error("Give a reason for the credit note.");
                      if (demo)
                        setData((d) => {
                          const list = d.creditNotes ?? [];
                          // A second tap before busy renders must not issue two.
                          if (list.some((c) => c.id === note.id)) return d;
                          return {
                            ...d,
                            creditNotes: [
                              ...list,
                              {
                                ...note,
                                number: `CN-${1001 + list.length}`,
                                customer_id: currentInvoice.customer_id,
                              },
                            ],
                          };
                        });
                      else {
                        await api.createCreditNote(note);
                        await sync();
                      }
                    }, "Credit note issued");
                    if (ok) setCreditOpen(false);
                    return !!ok;
                  }}
                />
              )}
              {creditView && (
                <div className="credit-view-bar" role="status">
                  <span>
                    Showing credit note <b>{creditView.number}</b>
                  </span>
                  <div className="button-row">
                    <button
                      type="button"
                      className="btn secondary"
                      disabled={sending}
                      onClick={() =>
                        void sendCreditNote(creditView, currentInvoice)
                      }
                    >
                      <Send size={16} />
                      {sending ? "Preparing PDF…" : "Send on WhatsApp"}
                    </button>
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => void print(creditView.number)}
                    >
                      <Printer size={16} />
                      Print / Save PDF
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setCreditView(null)}
                    >
                      <ArrowLeft size={15} />
                      Back to invoice
                    </button>
                  </div>
                </div>
              )}
              <div className="print-area">
                {creditView ? (
                  <CreditNotePrint
                    note={creditView}
                    invoice={currentInvoice}
                    business={data.business}
                    payments={invoicePayments}
                    credits={invoiceCredits}
                    mono={mono}
                  />
                ) : (
                  <InvoicePrint
                    invoice={currentInvoice}
                    business={data.business}
                    payments={invoicePayments}
                    credits={invoiceCredits}
                    mono={mono}
                  />
                )}
              </div>
              {invoiceCredits.some(
                (c) => c.invoice_id === currentInvoice.id,
              ) && (
                <div className="payment-history credit-history">
                  <h3>Credit notes</h3>
                  {invoiceCredits
                    .filter((c) => c.invoice_id === currentInvoice.id)
                    .map((c) => (
                      <div key={c.id}>
                        <span>
                          <b>{c.number}</b> · {dateLabel(c.date)} · {c.reason}
                        </span>
                        <b>−{money(c.amount)}</b>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => {
                            setCreditView(c);
                            document
                              .querySelector(".modal-body")
                              ?.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                        >
                          View {c.number}
                        </button>
                      </div>
                    ))}
                </div>
              )}
              {invoicePayments.some(
                (p) => p.invoice_id === currentInvoice.id,
              ) && (
                <div className="payment-history">
                  <h3>Payment history</h3>
                  {invoicePayments
                    .filter((p) => p.invoice_id === currentInvoice.id)
                    .map((p) => (
                      <div key={p.id}>
                        <span>
                          {dateLabel(p.date)} · {p.method}
                          {p.reference ? ` · ${p.reference}` : ""}
                        </span>
                        <b>{money(p.amount)}</b>
                      </div>
                    ))}
                </div>
              )}
            </>
          ) : (
            <>
              <InvoiceForm
                // Remounting on the way in and out of a correction is the point:
                // the form seeds its state once, so a shared instance would show
                // the new-invoice draft when editing, and the edited invoice
                // afterwards.
                key={editing ? `edit-${currentInvoice?.id}` : "new"}
                data={data}
                recentInvoices={
                  demo
                    ? [...data.invoices].reverse()
                    : recentInvoices.data?.owner === session?.user.id
                      ? recentInvoices.data?.rows
                      : []
                }
                busy={busy}
                template={template}
                invoice={editing ? currentInvoice : undefined}
                onCancel={() => {
                  setEditing(false);
                  setError("");
                }}
                presetCustomer={presetCustomer}
                onPresetConsumed={() => setPresetCustomer("")}
                onAddCustomer={() => {
                  setCustomerEdit(undefined);
                  setError("");
                  setCustomerOverInvoice(true);
                }}
                onSave={async (input) => {
                  if (editing) {
                    const saved = await updateInvoice(input);
                    if (saved) setEditing(false);
                    return !!saved;
                  }
                  const ok = await act(async () => {
                    validateInvoice(input);
                    if (demo) {
                      const customer = data.customers.find(
                        (c) => c.id === input.customer_id,
                      )!;
                      const invoice: Invoice = {
                        ...input,
                        ...totals(input.items, input.tax_rate),
                        customer: { ...customer },
                        business: { ...data.business },
                        number: `OP-${1001 + data.invoices.length}`,
                        voided: false,
                      };
                      setData((d) => ({
                        ...d,
                        invoices: [...d.invoices, invoice],
                        payments: input.deposit
                          ? [
                              ...d.payments,
                              {
                                id: crypto.randomUUID(),
                                invoice_id: invoice.id,
                                date: invoice.date,
                                amount: input.deposit,
                                method: input.method,
                                reference: "Initial deposit",
                              },
                            ]
                          : d.payments,
                      }));
                      setSelected(invoice);
                    } else {
                      await api.createInvoice(input);
                      await sync();
                      // Read the invoice back rather than looking for it in the
                      // reference data, which carries no transactions at all.
                      setSelected(await api.getInvoice(input.id));
                    }
                  }, "Invoice created");
                  return !!ok;
                }}
              />
              {error && !customerOverInvoice && (
                <WriteError
                  error={error}
                  canRetry={canRetry}
                  waiting={waitingForSignal}
                  busy={busy}
                  onRetry={retryWrite}
                  safe="Trying again is safe — this invoice cannot be created twice."
                />
              )}
            </>
          )}
        </ModalShell>
      )}
      {confirming?.kind === "void" && (
        <ConfirmDialog
          title={`Void ${confirming.invoice.number}?`}
          intro={
            <>
              This voids <b>{confirming.invoice.number}</b> for{" "}
              <b>{confirming.invoice.customer.name}</b>, worth{" "}
              <b>{money(confirming.invoice.total)}</b>.
            </>
          }
          detail="It stays in your history and on the ledger, marked Void, and is excluded from every balance. Voiding cannot be undone."
          confirmLabel="Void invoice"
          busy={busy}
          error={
            error && (
              <WriteError
                error={error}
                canRetry={canRetry}
                waiting={waitingForSignal}
                busy={busy}
                onRetry={retryWrite}
                safe="Trying again will not void it twice."
              />
            )
          }
          onConfirm={() => void voidInvoice(confirming.invoice)}
          onCancel={() => {
            setConfirming(null);
            setError("");
          }}
        />
      )}
      {confirming?.kind === "deleteInvoice" && (
        <ConfirmDialog
          title={`Delete ${confirming.invoice.number}?`}
          intro={
            <>
              This permanently removes <b>{confirming.invoice.number}</b> for{" "}
              <b>{confirming.invoice.customer.name}</b>, worth{" "}
              <b>{money(confirming.invoice.total)}</b>.
            </>
          }
          detail={
            confirming.invoice.voided
              ? "It is already void and settles nothing, so no balance changes. It leaves your history and the ledger entirely, and its number is never reused — the gap in the numbering is all that will remain. This cannot be undone."
              : "Nothing has been paid against it, so no balance changes. It leaves your history and the ledger entirely, and its number is never reused — the gap in the numbering is all that will remain. If the invoice has already been sent to your customer, void it instead so your copy still matches theirs. This cannot be undone."
          }
          confirmPhrase={confirming.invoice.number}
          confirmLabel="Delete invoice"
          busy={busy}
          error={
            error && (
              <WriteError
                error={error}
                canRetry={canRetry}
                waiting={waitingForSignal}
                busy={busy}
                onRetry={retryWrite}
                safe="Trying again is safe."
              />
            )
          }
          onConfirm={() => void removeInvoice(confirming.invoice)}
          onCancel={() => {
            setConfirming(null);
            setError("");
          }}
        />
      )}
      {pendingPage && (
        <ConfirmDialog
          title="Leave without saving?"
          intro={
            <>
              Your business details have changes that have not been saved yet.
            </>
          }
          detail="A logo you have chosen is only a preview until you press Save details. Leaving now discards it."
          confirmLabel="Leave without saving"
          cancelLabel="Stay and save"
          busy={false}
          onConfirm={() => {
            const target = pendingPage;
            setPendingPage(null);
            setSettingsDirty(false);
            setPage(target);
            setSearch("");
            setFilter("All");
            window.scrollTo({ top: 0 });
          }}
          onCancel={() => setPendingPage(null)}
        />
      )}
      {confirming?.kind === "expense" && (
        <ConfirmDialog
          title="Delete this expense?"
          intro={
            <>
              This removes <b>{confirming.expense.description}</b> for{" "}
              <b>{money(confirming.expense.amount)}</b> on{" "}
              {dateLabel(confirming.expense.date)}.
            </>
          }
          detail="Expenses are your own record, so this affects nothing a customer holds. It cannot be undone."
          confirmLabel="Delete expense"
          busy={busy}
          error={
            error && (
              <WriteError
                error={error}
                canRetry={canRetry}
                waiting={waitingForSignal}
                busy={busy}
                onRetry={retryWrite}
                safe="Trying again is safe."
              />
            )
          }
          onConfirm={() => void removeExpense(confirming.expense)}
          onCancel={() => {
            setConfirming(null);
            setError("");
          }}
        />
      )}
      {confirming?.kind === "customer" && (
        <ConfirmDialog
          title="Delete this customer?"
          intro={
            <>
              This permanently deletes <b>{confirming.customer.name}</b> and
              their stored address, telephone, email and BRN.
            </>
          }
          detail="They have no invoices, so nothing on the ledger changes. Deleting cannot be undone."
          confirmPhrase={confirming.customer.name}
          confirmLabel="Delete customer"
          busy={busy}
          error={
            error && (
              <WriteError
                error={error}
                canRetry={canRetry}
                waiting={waitingForSignal}
                busy={busy}
                onRetry={retryWrite}
                safe="Trying again is safe."
              />
            )
          }
          onConfirm={() => void removeCustomer(confirming.customer)}
          onCancel={() => {
            setConfirming(null);
            setError("");
          }}
        />
      )}
    </div>
  );
}
