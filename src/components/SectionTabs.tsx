import { sectionTabs, section, type Page } from "../lib/nav";

/**
 * The views inside one destination: Customers holds the list and the balances,
 * Money holds every movement and the expenses alone. A segmented control rather
 * than more navigation, so the bars above and below stay at four places.
 */
export default function SectionTabs({
  page,
  onSelect,
}: {
  page: Page;
  onSelect: (p: Page) => void;
}) {
  const tabs = sectionTabs[section(page)];
  if (!tabs) return null;
  return (
    <nav className="section-tabs" aria-label="Views">
      {tabs.map((t) => (
        <button
          key={t.page}
          type="button"
          aria-current={page === t.page ? "page" : undefined}
          onClick={() => page !== t.page && onSelect(t.page)}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}
