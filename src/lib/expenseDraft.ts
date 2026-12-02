import { Preferences } from "@capacitor/preferences";
import { isNative } from "./platform";
import type { Expense } from "../domain";

export const keyFor = (owner: string) => `opervia.expenses.v1.${owner}`;
const writes = new Map<string, Promise<void>>();

export function parseExpenseDraft(value: string | null): Expense[] {
  if (!value) return [];
  const parsed: unknown = JSON.parse(value);
  if (
    !Array.isArray(parsed) ||
    parsed.length > 50 ||
    parsed.some(
      (row) =>
        !row ||
        typeof row.id !== "string" ||
        !/^[\da-f-]{36}$/i.test(row.id) ||
        typeof row.date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        typeof row.description !== "string" ||
        typeof row.category !== "string" ||
        (row.note !== undefined && typeof row.note !== "string") ||
        typeof row.amount !== "number" ||
        !Number.isFinite(row.amount),
    )
  )
    throw new Error("The saved expense draft could not be read.");
  return parsed as Expense[];
}

export async function readExpenseDraft(owner: string): Promise<Expense[]> {
  // A failed write leaves the previous draft in storage; still read that.
  await writes.get(owner)?.catch(() => {});
  const key = keyFor(owner);
  return parseExpenseDraft(
    isNative()
      ? (await Preferences.get({ key })).value
      : localStorage.getItem(key),
  );
}

/** Serialise native writes so an older keystroke cannot replace a newer draft. */
export function writeExpenseDraft(
  owner: string,
  rows: Expense[],
): Promise<void> {
  const key = keyFor(owner);
  const value = JSON.stringify(rows);
  if (!isNative()) {
    try {
      if (rows.length) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      return Promise.resolve();
    } catch (e) {
      return Promise.reject(e);
    }
  }
  const next = (writes.get(owner) ?? Promise.resolve())
    .catch(() => {})
    .then(() =>
      rows.length
        ? Preferences.set({ key, value })
        : Preferences.remove({ key }),
    );
  writes.set(owner, next);
  void next
    .finally(() => {
      if (writes.get(owner) === next) writes.delete(owner);
    })
    .catch(() => {});
  return next;
}
