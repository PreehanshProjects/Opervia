import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { isNative } from "./platform";
import { dateLabel, money, type Business } from "../domain";

/**
 * Getting a document and a reminder to a customer, the way small businesses in
 * Mauritius actually reach their customers: WhatsApp.
 */

/**
 * A phone number in the international form WhatsApp links need. Local numbers
 * (7 digits fixed, 8 digits mobile) are Mauritian, so they take +230.
 * Anything that cannot be read as a number returns null, and the link then
 * opens WhatsApp's own contact picker instead of the wrong chat.
 */
export function whatsappNumber(phone?: string): string | null {
  const digits = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (digits.length === 7 || digits.length === 8) return `230${digits}`;
  if (digits.length >= 10 && digits.length <= 15) return digits;
  return null;
}

export const whatsappLink = (phone: string | undefined, text: string) =>
  `https://wa.me/${whatsappNumber(phone) ?? ""}?text=${encodeURIComponent(text)}`;

export const telLink = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/**
 * Hands a link to whatever owns it: WhatsApp, the dialler. In the Android app
 * the WebView passes any address outside the app to the system, so this never
 * navigates Opervia itself away.
 */
export function openOutside(url: string) {
  if (isNative() || url.startsWith("tel:")) window.location.href = url;
  else window.open(url, "_blank", "noopener");
}

function payBy(business: Business) {
  if (!business.bankName.trim() || !business.accountNumber.trim()) return "";
  const holder = business.accountName.trim()
    ? ` (${business.accountName.trim()})`
    : "";
  return ` You can pay by bank transfer to ${business.bankName.trim()}, account ${business.accountNumber.trim()}${holder}.`;
}

/** The note that travels with an invoice. Says only what the invoice says. */
export function invoiceMessage(args: {
  business: Business;
  customer: string;
  number: string;
  total: number;
  balance: number;
  due: string;
}) {
  const { business, customer, number, total, balance, due } = args;
  const owed =
    balance <= 0
      ? " It is fully paid, thank you."
      : balance < total
        ? ` ${money(balance)} is still due, by ${dateLabel(due)}.${payBy(business)}`
        : ` Payment is due by ${dateLabel(due)}.${payBy(business)}`;
  return `Hello ${customer}, here is invoice ${number} from ${business.name} for ${money(total)}.${owed}`;
}

/** One friendly reminder covering everything a customer is late on. */
export function reminderMessage(args: {
  business: Business;
  customer: string;
  invoices: { number: string; balance: number; due: string }[];
}) {
  const { business, customer, invoices } = args;
  const total = invoices.reduce((s, i) => s + i.balance, 0);
  const lines =
    invoices.length === 1
      ? `invoice ${invoices[0].number} for ${money(invoices[0].balance)} was due on ${dateLabel(invoices[0].due)}.`
      : `these invoices are past their due date:\n${invoices
          .map(
            (i) =>
              `• ${i.number}: ${money(i.balance)}, due ${dateLabel(i.due)}`,
          )
          .join("\n")}\nTotal: ${money(total)}.`;
  return `Hello ${customer}, a friendly reminder from ${business.name}: ${lines}${payBy(business)} If you have already paid, thank you, and please ignore this message.`;
}

/**
 * The on-screen invoice sheet as an A4 PDF. The sheet is drawn at its full
 * desktop width whatever the screen, so a phone sends the same page a laptop
 * prints. The libraries load on first use only.
 */
export async function paperPdf(paper: HTMLElement): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas-pro"),
    import("jspdf"),
  ]);
  const canvas = await html2canvas(paper, {
    scale: 2,
    backgroundColor: "#ffffff",
    logging: false,
    // A desktop-width window, so the phone's shrink-to-fit rules stand down.
    windowWidth: 1280,
    onclone: (_doc, clone) => {
      clone.style.transform = "none";
      clone.style.margin = "0";
      clone.style.boxShadow = "none";
      clone.style.width = "794px";
      clone.style.minWidth = "794px";
      clone.style.maxWidth = "794px";
    },
  });
  const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  // Canvas pixels that fill one A4 page at full width.
  const slice = Math.floor((canvas.width * pageH) / pageW);
  for (let top = 0, page = 0; top < canvas.height - 4; top += slice, page++) {
    const part = document.createElement("canvas");
    part.width = canvas.width;
    part.height = Math.min(slice, canvas.height - top);
    const ctx = part.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, part.width, part.height);
    ctx.drawImage(canvas, 0, -top);
    if (page) pdf.addPage();
    pdf.addImage(
      part.toDataURL("image/jpeg", 0.92),
      "JPEG",
      0,
      0,
      pageW,
      (part.height * pageW) / part.width,
    );
  }
  return pdf.output("blob");
}

export type SendOutcome = "shared" | "cancelled" | "needs-tap" | "downloaded";

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/**
 * Offers the PDF to the phone's share sheet, where WhatsApp is. A desktop
 * browser that cannot share files downloads it instead; the caller then offers
 * WhatsApp with the message ready, for the file to be attached there.
 *
 * "needs-tap": the browser wants a fresh tap before it will share, because
 * making the PDF took longer than it allows. The caller shows a button that
 * calls this again with the same file.
 */
export async function sharePdf(
  blob: Blob,
  filename: string,
  text: string,
): Promise<SendOutcome> {
  if (isNative()) {
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data: await toBase64(blob),
      directory: Directory.Cache,
    });
    try {
      await Share.share({
        title: filename,
        text,
        url: uri,
        dialogTitle: "Send invoice",
      });
      return "shared";
    } catch (e) {
      if (/cancel/i.test(String((e as Error)?.message ?? e)))
        return "cancelled";
      throw e;
    }
  }
  const file = new File([blob], filename, { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename, text });
      return "shared";
    } catch (e) {
      const name = (e as DOMException)?.name;
      if (name === "AbortError") return "cancelled";
      if (name === "NotAllowedError") return "needs-tap";
      // Anything else: fall back to the download below.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}
