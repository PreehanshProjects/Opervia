import { useEffect, useState } from "react";

/**
 * Whether the device believes it has a connection. "Online" is a promise the
 * browser cannot always keep (a weak signal still counts as online), so this is
 * used to say when saving cannot work, and to retry the moment the connection
 * comes back — never to claim that a save will succeed.
 */
export function useOnline() {
  const [online, setOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine,
  );
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    addEventListener("online", up);
    addEventListener("offline", down);
    return () => {
      removeEventListener("online", up);
      removeEventListener("offline", down);
    };
  }, []);
  return online;
}
