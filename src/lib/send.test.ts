import { describe, expect, it } from "vitest";
import { defaultBusiness } from "../domain";
import {
  invoiceMessage,
  reminderMessage,
  whatsappLink,
  whatsappNumber,
} from "./send";

describe("whatsappNumber", () => {
  it("reads local Mauritian numbers as +230", () => {
    expect(whatsappNumber("5251 2345")).toBe("23052512345");
    expect(whatsappNumber("208 1234")).toBe("2302081234");
  });
  it("keeps numbers already in international form", () => {
    expect(whatsappNumber("+230 5251 2345")).toBe("23052512345");
    expect(whatsappNumber("00230 5251 2345")).toBe("23052512345");
    expect(whatsappNumber("+33 6 12 34 56 78")).toBe("33612345678");
  });
  it("refuses what is not a phone number, so WhatsApp asks who to send to", () => {
    expect(whatsappNumber("")).toBeNull();
    expect(whatsappNumber("ask at the counter")).toBeNull();
    expect(whatsappNumber("123")).toBeNull();
    expect(whatsappLink("", "Hi")).toBe("https://wa.me/?text=Hi");
  });
});

const business = {
  ...defaultBusiness,
  name: "Test Traders",
  bankName: "Example Bank",
  accountNumber: "000012340000",
  accountName: "Test Traders Ltd",
};

describe("invoiceMessage", () => {
  it("states the amount still due and how to pay", () => {
    const text = invoiceMessage({
      business,
      customer: "Coastal Kitchen",
      number: "OP-1003",
      total: 1740,
      balance: 740,
      due: "2026-11-28",
    });
    expect(text).toContain("invoice OP-1003 from Test Traders");
    expect(text).toMatch(
      /Rs\s740\.00 is still owed; it was due on 28 Nov 2026/,
    );
    expect(text).toContain(
      "Example Bank, account 000012340000 (Test Traders Ltd)",
    );
  });
  it("asks for an invoice not yet due by its date", () => {
    const text = invoiceMessage({
      business,
      customer: "A",
      number: "OP-9",
      total: 10,
      balance: 10,
      due: "2999-01-31",
    });
    expect(text).toContain("Payment is due by 31 Jan 2999.");
  });
  it("says a paid invoice is paid, and asks for nothing", () => {
    const text = invoiceMessage({
      business,
      customer: "Coastal Kitchen",
      number: "OP-1003",
      total: 1740,
      balance: 0,
      due: "2026-11-28",
    });
    expect(text).toContain("fully paid");
    expect(text).not.toContain("bank transfer");
  });
  it("leaves the bank line out until bank details are saved", () => {
    const text = invoiceMessage({
      business: { ...business, bankName: "", accountNumber: "" },
      customer: "A",
      number: "OP-1",
      total: 10,
      balance: 10,
      due: "2026-11-28",
    });
    expect(text).not.toContain("bank transfer");
  });
});

describe("reminderMessage", () => {
  it("lists every late invoice with a total", () => {
    const text = reminderMessage({
      business,
      customer: "Coastal Kitchen",
      invoices: [
        { number: "OP-1003", balance: 1740, due: "2026-10-29" },
        { number: "OP-1007", balance: 260.5, due: "2026-11-12" },
      ],
    });
    expect(text).toContain("OP-1003");
    expect(text).toContain("OP-1007");
    expect(text).toMatch(/Total: Rs\s2,000\.50/);
    expect(text).toContain("If you have already paid");
  });
});
