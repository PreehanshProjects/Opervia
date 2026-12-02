import { Search, SlidersHorizontal, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

/**
 * The filter row above a list. Every control writes to the query that the
 * server runs, so what you filter is what gets counted — the total under the
 * table is the size of the filtered set, not of the page.
 */
export default function FilterBar({
  search,
  setSearch,
  searchLabel,
  from,
  to,
  setRange,
  active,
  onClear,
  children,
}: {
  search: string;
  setSearch: (s: string) => void;
  searchLabel: string;
  from: string;
  to: string;
  setRange: (from: string, to: string) => void;
  /** How many filters are currently narrowing the list. */
  active: number;
  onClear: () => void;
  /** Selects specific to the view: status, customer, category. */
  children?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const controlsId = useId();
  return (
    <div className="filter-bar">
      <div className="search-box">
        <Search size={17} />
        <input
          aria-label={searchLabel}
          placeholder={searchLabel}
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {!!search && (
          <button
            type="button"
            className="icon-button search-clear"
            aria-label="Clear search"
            onClick={() => setSearch("")}
          >
            <X size={16} />
          </button>
        )}
      </div>
      <button
        type="button"
        className="btn secondary mobile-filter-toggle"
        aria-expanded={expanded}
        aria-controls={controlsId}
        onClick={() => setExpanded(!expanded)}
      >
        <SlidersHorizontal size={17} />
        Filters{active > 0 && <span className="filter-count">{active}</span>}
      </button>
      <div
        id={controlsId}
        className={`filter-controls ${expanded ? "is-open" : ""}`}
      >
        {children}
        <div className="filter-date">
          <label htmlFor="filter-from">From</label>
          <input
            id="filter-from"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => setRange(e.target.value, to)}
          />
        </div>
        <div className="filter-date">
          <label htmlFor="filter-to">To</label>
          <input
            id="filter-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => setRange(from, e.target.value)}
          />
        </div>
      </div>
      {active > 0 && (
        <button type="button" className="text-button" onClick={onClear}>
          <X size={15} />
          Clear {active === 1 ? "filter" : `${active} filters`}
        </button>
      )}
    </div>
  );
}
