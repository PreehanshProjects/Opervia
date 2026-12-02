import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import ConfirmDialog from "./ConfirmDialog";

let scrollLocks = 0;
let previousOverflow = "";

export default function ModalShell({
  title,
  onClose,
  children,
  wide = false,
  suspended = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  suspended?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [discarding, setDiscarding] = useState(false);
  function requestClose() {
    if (ref.current?.querySelector('form[data-dirty="true"]'))
      setDiscarding(true);
    else onClose();
  }
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;
  // While another dialog is stacked above this one, it keeps its DOM (and so
  // its form state) but hands over Escape and the focus trap to the dialog on top.
  const suspendedRef = useRef(suspended);
  suspendedRef.current = suspended || discarding;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement;
    const first = ref.current?.querySelector<HTMLElement>(
      "input,select,textarea,button:not(.icon-button)",
    );
    // Opening a sheet should not immediately cover half a phone with its keyboard.
    if (matchMedia("(max-width: 760px)").matches)
      ref.current?.focus({ preventScroll: true });
    else first?.focus({ preventScroll: true });
    if (scrollLocks++ === 0) previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function key(e: KeyboardEvent) {
      if (suspendedRef.current) return;
      if (e.key === "Escape") closeRef.current();
      if (e.key === "Tab") {
        const elements = [
          ...ref.current!.querySelectorAll<HTMLElement>(
            "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary",
          ),
        ].filter(
          (element) =>
            element.getClientRects().length > 0 && !element.closest("[inert]"),
        );
        const first = elements[0],
          last = elements.at(-1);
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          last?.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      if (--scrollLocks === 0) document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", key);
      if (prev?.isConnected) prev.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const backdrop = ref.current?.parentElement;
    let frame = 0;
    function resize() {
      // Do not constrain the viewport during pinch zoom.
      if (!viewport || !backdrop) return;
      const zoomed = viewport.scale > 1.05;
      backdrop.style.setProperty(
        "--sheet-height",
        zoomed ? "100dvh" : `${viewport.height}px`,
      );
      backdrop.style.setProperty(
        "--sheet-top",
        zoomed ? "0px" : `${viewport.offsetTop}px`,
      );
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const active = document.activeElement;
        if (
          !zoomed &&
          active instanceof HTMLElement &&
          active.matches("input,textarea,select") &&
          ref.current?.contains(active)
        )
          active.scrollIntoView({ block: "nearest" });
      });
    }
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
    };
  }, []);
  return (
    <>
      <div
        className={`modal-backdrop ${suspended || discarding ? "modal-suspended" : ""}`}
      >
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          inert={suspended || discarding}
          className={`modal ${wide ? "modal-wide" : ""}`}
        >
          <div className="modal-header">
            <h2>{title}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close dialog"
              onClick={requestClose}
            >
              <X size={21} />
            </button>
          </div>
          <div className="modal-body">{children}</div>
        </div>
      </div>
      {discarding && (
        <ConfirmDialog
          title="Discard unsaved changes?"
          intro="Your changes have not been saved."
          detail="Keep editing to finish, or discard these changes and close."
          confirmLabel="Discard changes"
          cancelLabel="Keep editing"
          busy={false}
          onCancel={() => setDiscarding(false)}
          onConfirm={onClose}
        />
      )}
    </>
  );
}
