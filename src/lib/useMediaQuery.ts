import { useEffect, useState } from "react";

/** Phone layout: the width where the sidebar gives way to the bottom bar. */
export const PHONE = "(max-width: 760px)";

/** Tracks a media query, for behaviour that CSS alone cannot switch. */
export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(
    () => typeof matchMedia !== "undefined" && matchMedia(query).matches,
  );
  useEffect(() => {
    const list = matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}
