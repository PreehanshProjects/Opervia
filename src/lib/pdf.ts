import type { jsPDF as JsPDF } from "jspdf";
import {
  balance,
  credited,
  dateLabel,
  lineTotal,
  money,
  paid,
  type Business,
  type CreditNote,
  type Invoice,
  type Payment,
} from "../domain";

/**
 * The invoice and the credit note as real PDF documents: text a customer can
 * select, search and copy, at a fraction of the size of a picture of the page.
 *
 * This draws the same content as InvoicePrint, in the same order, from the same
 * data: the invoice's own business and customer snapshot, the current logo,
 * payments and credit notes. When InvoicePrint gains a line, this should too.
 * Helvetica stands in for the screen fonts because it is built into every PDF
 * reader, so nothing has to be embedded.
 */

const A4 = { w: 595.28, h: 841.89 };
const M = 42; // page margin, points
const INNER = A4.w - M * 2;

type Ink = {
  ink: string;
  soft: string;
  rule: string;
  band: string | null;
  brand: string;
};
const COLOUR: Ink = {
  ink: "#29362d",
  soft: "#7a8672",
  rule: "#e7ebdf",
  band: "#eef2e7",
  brand: "#173f35",
};
const MONO: Ink = {
  ink: "#000000",
  soft: "#555555",
  rule: "#bbbbbb",
  band: null,
  brand: "#000000",
};

/** Currency with a plain space: the PDF fonts have no use for a no-break one. */
const rs = (n: number) => money(n).replace(/ /g, " ");

async function logoImage(logo: string) {
  if (!logo) return null;
  // jsPDF reads PNG and JPEG. Anything else (WebP) is redrawn as PNG first.
  if (/^data:image\/(png|jpe?g);/i.test(logo)) {
    const size = await new Promise<{ w: number; h: number }>((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => resolve({ w: 1, h: 1 });
      img.src = logo;
    });
    return { data: logo, ...size };
  }
  return new Promise<{ data: string; w: number; h: number } | null>(
    (resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext("2d")!.drawImage(img, 0, 0);
        resolve({
          data: canvas.toDataURL("image/png"),
          w: img.naturalWidth,
          h: img.naturalHeight,
        });
      };
      img.onerror = () => resolve(null);
      img.src = logo;
    },
  );
}

class Sheet {
  y = M;
  constructor(
    readonly pdf: JsPDF,
    readonly c: Ink,
  ) {}
  font(size: number, style: "normal" | "bold" = "normal", color = this.c.ink) {
    this.pdf.setFont("helvetica", style);
    this.pdf.setFontSize(size);
    this.pdf.setTextColor(color);
  }
  text(
    s: string,
    x: number,
    y: number,
    opts: { align?: "left" | "right"; maxWidth?: number } = {},
  ) {
    this.pdf.text(s, x, y, {
      align: opts.align ?? "left",
      maxWidth: opts.maxWidth,
    });
  }
  lines(s: string, width: number): string[] {
    return s ? (this.pdf.splitTextToSize(s, width) as string[]) : [];
  }
  rule(y: number, color = this.c.rule, width = 0.6, x1 = M, x2 = A4.w - M) {
    this.pdf.setDrawColor(color);
    this.pdf.setLineWidth(width);
    this.pdf.line(x1, y, x2, y);
  }
  /** Starts a fresh page when the next block would run off this one. */
  room(height: number, onBreak?: () => void) {
    if (this.y + height <= A4.h - M - 30) return;
    this.pdf.addPage();
    this.y = M;
    onBreak?.();
  }
}

type Doc = {
  title: string;
  number: string;
  status: string;
  business: Business;
  logo: string;
  customer: Invoice["customer"];
  dates: [string, string][];
};

async function header(s: Sheet, d: Doc) {
  const { business: b } = d;
  let x = M;
  const image = await logoImage(d.logo);
  if (image) {
    const h = 46;
    const w = Math.min(120, (image.w / image.h) * h);
    try {
      s.pdf.addImage(image.data, x, s.y, w, h);
      x += w + 14;
    } catch {
      // An unreadable logo never stops the document going out.
    }
  }
  const textWidth = INNER - (x - M) - 170;
  let y = s.y + 7;
  s.font(6.5, "normal", s.c.soft);
  s.pdf.setCharSpace(0.8);
  s.text((b.subtitle || "INVOICE / SALES INVOICE").toUpperCase(), x, y);
  s.pdf.setCharSpace(0);
  y += 18;
  s.font(17, "bold", s.c.brand);
  for (const line of s.lines(b.name, textWidth)) {
    s.text(line, x, y);
    y += 19;
  }
  s.font(8.5, "normal", s.c.soft);
  for (const line of [
    b.proprietor ? `Proprietor: ${b.proprietor}` : "",
    b.address,
    [b.phone, b.email].filter(Boolean).join(" · "),
    b.brn ? `Business registration no. ${b.brn}` : "",
  ]
    .filter(Boolean)
    .flatMap((l) => s.lines(l, textWidth))) {
    s.text(line, x, y);
    y += 11.5;
  }
  const right = A4.w - M;
  s.font(17, "normal", s.c.ink);
  s.pdf.setCharSpace(1);
  s.text(d.title, right, s.y + 14, { align: "right" });
  s.pdf.setCharSpace(0);
  s.font(10.5, "bold", s.c.ink);
  s.text(d.number, right, s.y + 32, { align: "right" });
  s.font(6.5, "normal", s.c.soft);
  s.text(d.status, right, s.y + 45, { align: "right" });
  s.y = Math.max(y, s.y + 52) + 8;
  s.rule(s.y, s.c.brand, 1.2);
  s.y += 26;

  // Bill to, and the dates.
  const top = s.y;
  s.font(6.5, "normal", s.c.soft);
  s.pdf.setCharSpace(0.8);
  s.text("BILL TO", M, s.y);
  s.pdf.setCharSpace(0);
  s.y += 15;
  s.font(10.5, "bold", s.c.ink);
  s.text(d.customer.name, M, s.y, { maxWidth: 300 });
  s.y += 14;
  s.font(8.5, "normal", s.c.soft);
  for (const line of [
    d.customer.address,
    d.customer.phone,
    d.customer.brn ? `BRN: ${d.customer.brn}` : "",
  ]
    .filter(Boolean)
    .flatMap((l) => s.lines(l, 300))) {
    s.text(line, M, s.y);
    s.y += 11.5;
  }
  let dy = top + 4;
  for (const [label, value] of d.dates) {
    s.font(8.5, "normal", s.c.soft);
    s.text(label, A4.w - M - 160, dy);
    s.font(8.5, "normal", s.c.ink);
    s.text(value, A4.w - M, dy, { align: "right" });
    dy += 16;
  }
  s.y = Math.max(s.y, dy) + 14;
}

type Row = { description: string; section?: string; cells: string[] };
const COLS = [
  { label: "QTY", w: 48 },
  { label: "UNIT", w: 46 },
  { label: "UNIT PRICE", w: 84 },
  { label: "AMOUNT", w: 88 },
];

function table(s: Sheet, rows: Row[], columns = COLS) {
  const fixed = columns.reduce((t, c) => t + c.w, 0);
  const descW = INNER - fixed;
  const head = () => {
    if (s.c.band) {
      s.pdf.setFillColor(s.c.band);
      s.pdf.rect(M, s.y, INNER, 22, "F");
    }
    s.font(6.8, "bold", s.c.ink);
    s.text("DESCRIPTION", M + 8, s.y + 14);
    let x = M + descW;
    for (const c of columns) {
      x += c.w;
      s.text(c.label, x - 8, s.y + 14, { align: "right" });
    }
    s.y += 22;
    s.rule(s.y, s.c.band ? "#d9e2cb" : s.c.ink, s.c.band ? 0.6 : 1);
  };
  head();
  for (const r of rows) {
    s.font(8.5);
    const prefix = r.section ? `${r.section} · ` : "";
    const desc = s.lines(prefix + r.description, descW - 16);
    const h = Math.max(24, desc.length * 11 + 13);
    s.room(h, head);
    // The section prints quieter than the line it heads.
    desc.forEach((line, i) => {
      if (i === 0 && prefix && line.startsWith(prefix)) {
        s.font(8.5, "normal", s.c.soft);
        s.text(prefix, M + 8, s.y + 15);
        const offset = s.pdf.getTextWidth(prefix);
        s.font(8.5, "normal", s.c.ink);
        s.text(line.slice(prefix.length), M + 8 + offset, s.y + 15);
      } else {
        s.font(8.5, "normal", s.c.ink);
        s.text(line, M + 8, s.y + 15 + i * 11);
      }
    });
    let x = M + descW;
    s.font(8.5, "normal", s.c.ink);
    r.cells.forEach((cell, i) => {
      x += columns[i].w;
      s.text(cell, x - 8, s.y + 15, { align: "right" });
    });
    s.y += h;
    s.rule(s.y);
  }
  s.y += 18;
}

function bottom(
  s: Sheet,
  b: Business,
  notes: string,
  totals: { label: string; value: string; grand?: boolean }[],
) {
  const leftW = INNER - 230;
  const leftLines = [...s.lines(notes, leftW), ...s.lines(b.terms, leftW)];
  const bank = [
    b.bankName ? `Bank: ${b.bankName}` : "",
    b.accountName ? `Account holder: ${b.accountName}` : "",
    b.accountNumber ? `Account number: ${b.accountNumber}` : "",
  ].filter(Boolean);
  const leftH =
    16 + leftLines.length * 11 + (bank.length ? 24 + bank.length * 11 : 0);
  const rightH = totals.length * 22 + 10;
  s.room(Math.max(leftH, rightH) + 10);
  const top = s.y;
  s.font(8, "bold", s.c.ink);
  s.text("Notes & payment terms", M, s.y);
  s.y += 14;
  s.font(8, "normal", s.c.soft);
  for (const line of leftLines) {
    s.text(line, M, s.y);
    s.y += 11;
  }
  if (bank.length) {
    s.y += 10;
    s.font(8, "bold", s.c.ink);
    s.text("Bank payment details", M, s.y);
    s.y += 13;
    s.font(8, "normal", s.c.soft);
    for (const line of bank) {
      s.text(line, M, s.y);
      s.y += 11;
    }
  }
  const x1 = A4.w - M - 210;
  const x2 = A4.w - M;
  let ty = top;
  for (const t of totals) {
    if (t.grand) {
      s.rule(ty - 10, s.c.brand, 0.8, x1, x2);
      s.font(8.5, "normal", s.c.ink);
      s.text(t.label, x1, ty + 4);
      s.font(13, "bold", s.c.brand);
      s.text(t.value, x2, ty + 4, { align: "right" });
      ty += 12;
      s.rule(ty, s.c.brand, 0.8, x1, x2);
      ty += 20;
    } else {
      s.font(8.5, "normal", s.c.ink);
      s.text(t.label, x1, ty);
      s.font(8.5, "bold", s.c.ink);
      s.text(t.value, x2, ty, { align: "right" });
      ty += 22;
    }
  }
  s.y = Math.max(s.y, ty) + 20;
}

function signatures(s: Sheet, b: Business) {
  s.room(90);
  s.y = Math.max(s.y + 30, s.y);
  const w = 170;
  s.pdf.setLineDashPattern([2, 2], 0);
  s.rule(s.y, s.c.soft, 0.5, M, M + w);
  s.rule(s.y, s.c.soft, 0.5, A4.w - M - w, A4.w - M);
  s.pdf.setLineDashPattern([], 0);
  s.font(7.5, "normal", s.c.soft);
  s.text("Customer’s signature", M + w / 2 - 34, s.y + 12);
  s.text(`Signature for ${b.name}`, A4.w - M - w / 2, s.y + 12, {
    align: "right",
    maxWidth: w,
  });
  s.y += 34;
  s.rule(s.y);
  s.y += 14;
  s.font(7, "normal", s.c.soft);
  s.text("Thank you for your business.", M, s.y);
  s.text("Created with Opervia", A4.w - M, s.y, { align: "right" });
}

async function start(mono: boolean) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });
  return new Sheet(pdf, mono ? MONO : COLOUR);
}

/** An invoice as a text PDF, matching the printed sheet. */
export async function invoicePdf(args: {
  invoice: Invoice;
  payments: Payment[];
  credits: CreditNote[];
  logo: string;
  mono?: boolean;
}): Promise<Blob> {
  const { invoice, payments, credits, logo } = args;
  const s = await start(!!args.mono);
  s.pdf.setProperties({
    title: `Invoice ${invoice.number}`,
    subject: `Invoice ${invoice.number} for ${invoice.customer.name}`,
    author: invoice.business.name,
    creator: "Opervia",
  });
  await header(s, {
    title: "INVOICE",
    number: invoice.number,
    status: invoice.voided ? "VOID" : "CASH / CREDIT SALES",
    business: invoice.business,
    logo,
    customer: invoice.customer,
    dates: [
      ["Invoice date", dateLabel(invoice.date)],
      ["Payment due", dateLabel(invoice.due_date)],
    ],
  });
  table(
    s,
    invoice.items.map((item) => ({
      description: item.description,
      section: item.section,
      cells: [
        String(item.quantity),
        item.unit,
        rs(item.price),
        rs(lineTotal(item)),
      ],
    })),
  );
  const creditTotal = credited(invoice, credits);
  bottom(s, invoice.business, invoice.notes, [
    { label: "Subtotal", value: rs(invoice.subtotal) },
    ...(invoice.tax_rate
      ? [{ label: `Tax (${invoice.tax_rate}%)`, value: rs(invoice.tax) }]
      : []),
    { label: "Total", value: rs(invoice.total), grand: true },
    { label: "Amount paid / deposit", value: rs(paid(invoice, payments)) },
    ...(creditTotal ? [{ label: "Credit notes", value: rs(creditTotal) }] : []),
    { label: "Balance due", value: rs(balance(invoice, payments, credits)) },
  ]);
  signatures(s, invoice.business);
  return s.pdf.output("blob");
}

/** A credit note as a text PDF: what it corrects, why, and what is owed now. */
export async function creditNotePdf(args: {
  note: CreditNote;
  invoice: Invoice;
  payments: Payment[];
  credits: CreditNote[];
  logo: string;
  mono?: boolean;
}): Promise<Blob> {
  const { note, invoice, payments, credits, logo } = args;
  const s = await start(!!args.mono);
  s.pdf.setProperties({
    title: `Credit note ${note.number}`,
    subject: `Credit note ${note.number} against invoice ${invoice.number}`,
    author: invoice.business.name,
    creator: "Opervia",
  });
  await header(s, {
    title: "CREDIT NOTE",
    number: note.number,
    status: `AGAINST INVOICE ${invoice.number}`,
    business: invoice.business,
    logo,
    customer: invoice.customer,
    dates: [
      ["Credit note date", dateLabel(note.date)],
      ["Invoice date", dateLabel(invoice.date)],
    ],
  });
  table(
    s,
    [
      {
        description: note.reason,
        section: `Invoice ${invoice.number}`,
        cells: [rs(note.amount)],
      },
    ],
    [{ label: "AMOUNT CREDITED", w: 120 }],
  );
  // Everything up to and including this note, so a reprint later still reads
  // as it did on the day it was issued.
  const upTo = credits.filter(
    (c) =>
      c.date < note.date || (c.date === note.date && c.number <= note.number),
  );
  const earlier = credited(
    invoice,
    upTo.filter((c) => c.id !== note.id),
  );
  bottom(s, invoice.business, "", [
    { label: "Invoice total", value: rs(invoice.total) },
    { label: "Paid", value: rs(paid(invoice, payments)) },
    ...(earlier ? [{ label: "Earlier credit notes", value: rs(earlier) }] : []),
    { label: "This credit note", value: rs(note.amount), grand: true },
    {
      label: "Balance now due",
      value: rs(balance(invoice, payments, credits)),
    },
  ]);
  signatures(s, invoice.business);
  return s.pdf.output("blob");
}
