import type { ReactNode } from "react";

export default function Stat({
  title,
  value,
  hint,
  icon,
  featured = false,
  className = "",
}: {
  title: string;
  value: string;
  hint: string;
  icon: ReactNode;
  featured?: boolean;
  className?: string;
}) {
  return (
    <div className={`stat-card ${featured ? "featured" : ""} ${className}`}>
      <div>
        <span>{title}</span>
        <i>{icon}</i>
      </div>
      {/* The currency format glues "Rs" to the number with a no-break space.
          A narrow phone strip must be able to put the number on its own
          line rather than clip it; wide layouts keep it on one (nowrap). */}
      <strong>{value.replace(/\u00a0/g, " ")}</strong>
      <p>{hint}</p>
    </div>
  );
}
