import { RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";

export default function WriteError({
  error,
  canRetry,
  busy,
  onRetry,
  safe,
  waiting = false,
}: {
  error: string;
  canRetry: boolean;
  busy: boolean;
  onRetry: () => void;
  safe?: string;
  /** The save failed for want of a signal and will go again by itself. */
  waiting?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A failed save must not remain below a sticky action bar on a phone.
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  // Back online with this save still waiting: retry it, through the same
  // handler as the button, so whatever follows a save (closing the form,
  // clearing a draft) happens exactly as if it had been tapped.
  const retry = useRef(onRetry);
  retry.current = onRetry;
  useEffect(() => {
    if (!waiting) return;
    const back = () => retry.current();
    addEventListener("online", back);
    return () => removeEventListener("online", back);
  }, [waiting]);
  return (
    <div className="error" role="alert" ref={ref} tabIndex={-1}>
      <p>{error}</p>
      {waiting && (
        <p className="waiting-note">
          <RefreshCw size={13} className="spin" /> Waiting for a connection. It
          will save by itself the moment the signal is back.
        </p>
      )}
      {canRetry && (
        <div className="error-actions">
          <button
            type="button"
            className="btn secondary"
            disabled={busy}
            onClick={onRetry}
          >
            <RefreshCw size={15} className={busy ? "spin" : ""} />
            {busy ? "Trying again…" : "Try again"}
          </button>
          {safe && <small>{safe}</small>}
        </div>
      )}
    </div>
  );
}
