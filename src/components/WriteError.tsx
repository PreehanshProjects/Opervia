import { RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";

export default function WriteError({
  error,
  canRetry,
  busy,
  onRetry,
  safe,
}: {
  error: string;
  canRetry: boolean;
  busy: boolean;
  onRetry: () => void;
  safe?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A failed save must not remain below a sticky action bar on a phone.
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  return (
    <div className="error" role="alert" ref={ref} tabIndex={-1}>
      <p>{error}</p>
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
