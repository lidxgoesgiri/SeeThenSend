import { useEffect, useState } from "react";

/** The time, looked up again every so often. Only for what is drawn in the browser: the server has another time. */
export function useNow(everyMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}
