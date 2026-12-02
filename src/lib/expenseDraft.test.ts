import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  parseExpenseDraft,
  readExpenseDraft,
  writeExpenseDraft,
} from "./expenseDraft";
import type { Expense } from "../domain";

const mock = vi.hoisted(() => ({
  native: false,
  values: new Map<string, string>(),
  set: vi.fn(),
  get: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("./platform", () => ({ isNative: () => mock.native }));
vi.mock("@capacitor/preferences", () => ({
  Preferences: { set: mock.set, get: mock.get, remove: mock.remove },
}));
const row: Expense = {
  id: "11111111-1111-4111-8111-111111111111",
  date: "2026-12-02",
  description: "Receipt",
  category: "Supplies",
  amount: 12.35,
  note: "",
};

beforeEach(() => {
  mock.native = false;
  mock.values.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => mock.values.get(key) ?? null,
    setItem: (key: string, value: string) => mock.values.set(key, value),
    removeItem: (key: string) => mock.values.delete(key),
  });
  mock.set.mockReset().mockImplementation(async ({ key, value }) => {
    mock.values.set(key, value);
  });
  mock.remove.mockReset().mockImplementation(async ({ key }) => {
    mock.values.delete(key);
  });
  mock.get.mockReset().mockImplementation(async ({ key }) => ({
    value: mock.values.get(key) ?? null,
  }));
});

describe("expense recovery", () => {
  it("keeps drafts isolated by owner and preserves stable retry ids", async () => {
    await writeExpenseDraft("a", [row]);
    expect(await readExpenseDraft("b")).toEqual([]);
    expect(await readExpenseDraft("a")).toEqual([row]);
    await writeExpenseDraft("b", [{ ...row, description: "Another account" }]);
    await writeExpenseDraft("a", []);
    expect(await readExpenseDraft("a")).toEqual([]);
    expect((await readExpenseDraft("b"))[0].description).toBe(
      "Another account",
    );
  });
  it("rejects corrupted data instead of passing it into the form", () => {
    expect(() => parseExpenseDraft("{")).toThrow();
    expect(() =>
      parseExpenseDraft(JSON.stringify([{ ...row, amount: "12" }])),
    ).toThrow();
    expect(() =>
      parseExpenseDraft(JSON.stringify(Array(51).fill(row))),
    ).toThrow();
  });
  it("reports storage failure without deleting the existing draft", async () => {
    await writeExpenseDraft("a", [row]);
    vi.stubGlobal("localStorage", {
      setItem: () => {
        throw new Error("Quota exceeded");
      },
      getItem: (key: string) => mock.values.get(key),
    });
    await expect(
      writeExpenseDraft("a", [{ ...row, description: "Changed" }]),
    ).rejects.toThrow("Quota");
    expect(await readExpenseDraft("a")).toEqual([row]);
  });
  it("serialises native writes, including clearing after save", async () => {
    mock.native = true;
    let release!: () => void;
    mock.set.mockImplementationOnce(async ({ key, value }) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      mock.values.set(key, value);
    });
    const first = writeExpenseDraft("native", [row]);
    const second = writeExpenseDraft("native", [
      { ...row, description: "Latest" },
    ]);
    const clear = writeExpenseDraft("native", []);
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    expect(mock.set).toHaveBeenCalledTimes(1);
    release();
    await Promise.all([first, second, clear]);
    expect(await readExpenseDraft("native")).toEqual([]);
  });
});
