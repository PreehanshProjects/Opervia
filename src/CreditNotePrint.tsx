import {
  balance,
  credited,
  dateLabel,
  money,
  paid,
  type Business,
  type CreditNote,
  type Invoice,
  type Payment,
} from "./domain";

/**
 * A credit note on paper. It reuses the invoice sheet's classes on purpose, so
 * it inherits everything already learned about printing this product: A4,
 * page breaks, mono mode. What it corrects, why, and what is owed now.
 */
export default function CreditNotePrint({
  note,
  invoice,
  business,
  payments,
  credits,
  mono = false,
}: {
  note: CreditNote;
  invoice: Invoice;
  business: Business;
  payments: Payment[];
  credits: CreditNote[];
  mono?: boolean;
}) {
  const b = invoice.business;
  const logo = business.logo;
  const earlier = credited(
    invoice,
    credits.filter(
      (c) =>
        c.id !== note.id &&
        (c.date < note.date ||
          (c.date === note.date && c.number < note.number)),
    ),
  );
  return (
    <article className={`invoice-paper ${mono ? "mono-paper" : ""}`}>
      <header className="paper-header">
        <div className="paper-identity">
          {logo && <img className="paper-logo" src={logo} alt="" />}
          <div>
            <span className="paper-eyebrow">
              {b.subtitle || "INVOICE / SALES INVOICE"}
            </span>
            <h1>{b.name}</h1>
            {b.proprietor && <p>Proprietor: {b.proprietor}</p>}
            <p>{b.address}</p>
            <p>{[b.phone, b.email].filter(Boolean).join(" · ")}</p>
            {b.brn && <p>Business registration no. {b.brn}</p>}
          </div>
        </div>
        <div className="paper-title">
          <h2>CREDIT NOTE</h2>
          <strong>{note.number}</strong>
          <p>AGAINST INVOICE {invoice.number}</p>
        </div>
      </header>
      <section className="paper-customer">
        <div>
          <span className="paper-eyebrow">BILL TO</span>
          <h3>{invoice.customer.name}</h3>
          <p>{invoice.customer.address}</p>
          <p>{invoice.customer.phone}</p>
          <p>{invoice.customer.brn ? `BRN: ${invoice.customer.brn}` : ""}</p>
        </div>
        <div>
          <p>
            <b>Credit note date</b>
            <span>{dateLabel(note.date)}</span>
          </p>
          <p>
            <b>Invoice date</b>
            <span>{dateLabel(invoice.date)}</span>
          </p>
        </div>
      </section>
      <table className="paper-table">
        <thead>
          <tr>
            <th>DESCRIPTION</th>
            <th>AMOUNT CREDITED</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <small>Invoice {invoice.number} · </small>
              {note.reason}
            </td>
            <td>{money(note.amount)}</td>
          </tr>
        </tbody>
      </table>
      <div className="paper-bottom">
        <div>
          <b>Notes & payment terms</b>
          <p>{b.terms}</p>
          {(b.bankName || b.accountName || b.accountNumber) && (
            <div className="paper-bank">
              <b>Bank payment details</b>
              {b.bankName && <p>Bank: {b.bankName}</p>}
              {b.accountName && <p>Account holder: {b.accountName}</p>}
              {b.accountNumber && <p>Account number: {b.accountNumber}</p>}
            </div>
          )}
        </div>
        <div className="paper-totals">
          <p>
            <span>Invoice total</span>
            <b>{money(invoice.total)}</b>
          </p>
          <p>
            <span>Paid</span>
            <b>{money(paid(invoice, payments))}</b>
          </p>
          {earlier > 0 && (
            <p>
              <span>Earlier credit notes</span>
              <b>{money(earlier)}</b>
            </p>
          )}
          <p className="paper-grand">
            <span>This credit note</span>
            <b>{money(note.amount)}</b>
          </p>
          <p>
            <span>Balance now due</span>
            <b>{money(balance(invoice, payments, credits))}</b>
          </p>
        </div>
      </div>
      <footer className="paper-signatures">
        <span>Customer’s signature</span>
        <span>Signature for {b.name}</span>
      </footer>
      <div className="paper-footer">
        Thank you for your business. <span>Created with Opervia</span>
      </div>
    </article>
  );
}
