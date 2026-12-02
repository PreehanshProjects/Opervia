import { useCallback, useEffect, useRef, useState } from "react";
import type { Expense } from "../domain";
import {
  keyFor,
  parseExpenseDraft,
  readExpenseDraft,
  writeExpenseDraft,
} from "./expenseDraft";
import { isNative } from "./platform";

const EMPTY: Expense[] = [];

export function useExpenseDraft(owner: string | undefined, demo: boolean) {
  const scope = demo ? "demo" : owner;
  const [state, setState] = useState<{
    scope?: string;
    rows: Expense[];
    ready: boolean;
    error: string;
    saving: boolean;
  }>({ rows: [], ready: false, error: "", saving: false });
  const generation = useRef(0);
  useEffect(() => {
    const mine = ++generation.current;
    setState({
      scope,
      rows: [],
      ready: !owner || demo,
      error: "",
      saving: false,
    });
    if (demo || !owner) return;
    void readExpenseDraft(owner)
      .then((rows) => {
        if (mine === generation.current)
          setState({ scope, rows, ready: true, error: "", saving: false });
      })
      .catch(() => {
        if (mine === generation.current)
          setState({
            scope,
            rows: [],
            ready: true,
            saving: false,
            error:
              "We could not recover your saved draft. New entries will stay here while this app is open.",
          });
      });
    return () => {
      generation.current++;
    };
  }, [scope, owner, demo]);
  // Another tab on the web shares this draft. Follow its writes, so saving
  // there and then typing here cannot write already-saved rows back.
  useEffect(() => {
    if (demo || !owner || isNative()) return;
    const key = keyFor(owner);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== key) return;
      generation.current++;
      try {
        const rows = parseExpenseDraft(e.newValue);
        setState({ scope, rows, ready: true, error: "", saving: false });
      } catch {
        setState({ scope, rows: [], ready: true, error: "", saving: false });
      }
    };
    addEventListener("storage", onStorage);
    return () => removeEventListener("storage", onStorage);
  }, [scope, owner, demo]);
  const setDraft = useCallback(
    (rows: Expense[]) => {
      const mine = ++generation.current;
      setState((s) => ({ ...s, scope, rows, saving: !demo && !!owner }));
      if (!owner || demo) return;
      void writeExpenseDraft(owner, rows)
        .then(() => {
          if (mine === generation.current)
            setState((s) => ({ ...s, saving: false, error: "" }));
        })
        .catch(() => {
          if (mine === generation.current)
            setState((s) => ({
              ...s,
              saving: false,
              error:
                "Draft could not be saved on this device. Keep this app open until you save your expenses.",
            }));
        });
    },
    [scope, owner, demo],
  );
  return {
    draft: state.scope === scope ? state.rows : EMPTY,
    setDraft,
    ready: state.scope === scope && state.ready,
    error: state.scope === scope ? state.error : "",
    saving: state.saving,
  };
}
