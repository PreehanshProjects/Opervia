import { ArrowRight, LogOut, ShieldCheck } from "lucide-react";
import Brand from "../Brand";
import { nav, section, type Page } from "../lib/nav";
import type { Data } from "../domain";

/** Desktop navigation. Below 760px this is hidden and BottomNav takes over. */
export default function Sidebar({
  data,
  invoiceCount,
  page,
  demo,
  go,
  logout,
}: {
  data: Data;
  /** From the workspace summary; data.invoices is empty when signed in. */
  invoiceCount: number;
  page: Page;
  demo: boolean;
  go: (p: Page) => void;
  logout: () => void;
}) {
  return (
    <aside className="sidebar">
      <a
        href="#"
        className="brand"
        onClick={(e) => {
          e.preventDefault();
          go("Overview");
        }}
      >
        <Brand />
      </a>
      {/* The brand above and the workspace row below are pinned; everything
          between them scrolls. On a short laptop screen the six nav items plus
          the note card run past the bottom of the viewport, and sign-out is not
          something the user may have to go looking for. */}
      <div className="sidebar-scroll">
        <div className="workspace">
          <span className="workspace-avatar">
            {data.business.name.charAt(0)}
          </span>
          <div>
            <b>{data.business.name}</b>
            <small>Business workspace</small>
          </div>
          <span className="workspace-status" />
        </div>
        <span className="nav-label">WORKSPACE</span>
        <nav>
          {nav.map((n) => (
            <button
              key={n.name}
              type="button"
              className={section(page) === n.name ? "active" : ""}
              aria-current={section(page) === n.name ? "page" : undefined}
              onClick={() => go(n.name)}
            >
              <n.icon size={19} />
              {n.label}
              {n.name === "Invoices" && (
                <span className="nav-count">{invoiceCount}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-note">
          <span className="note-symbol">✦</span>
          <b>A little more clarity.</b>
          <p>Keep your invoices, payments and everyday books in one place.</p>
          <button type="button" onClick={() => go("Settings")}>
            Make it yours <ArrowRight size={14} />
          </button>
        </div>
      </div>
      <div className="sidebar-bottom">
        <ShieldCheck size={17} />
        <span>{demo ? "Sample workspace" : "Private workspace"}</span>
        <button
          type="button"
          onClick={logout}
          className="icon-button"
          aria-label={demo ? "Exit demo" : "Sign out"}
        >
          <LogOut size={17} />
        </button>
      </div>
    </aside>
  );
}
