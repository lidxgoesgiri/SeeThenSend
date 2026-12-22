import { useEffect, useRef, useState } from "react";
import { ApiError } from "./api/client";

type State = { isRunning: boolean; error: ApiError | null };

const IDLE: State = { isRunning: false, error: null };

/** One button and its request. While it runs, a second press does nothing. */
export function useCommand<Args extends unknown[]>(action: (...args: Args) => Promise<void>) {
  const [{ isRunning, error }, setState] = useState(IDLE);
  const isTaken = useRef(false);
  const wait = error?.type === "/problems/rate-limited" ? (error.problem?.retry_after ?? 60) : null;

  useEffect(() => {
    if (wait === null) return;
    const timer = setTimeout(() => setState(IDLE), wait * 1000);
    return () => clearTimeout(timer);
  }, [wait, error]);

  async function run(...args: Args) {
    if (isTaken.current) return;
    isTaken.current = true;
    setState({ isRunning: true, error: null });
    try {
      await action(...args);
      setState(IDLE);
    } catch (cause) {
      setState(cause instanceof ApiError ? { isRunning: false, error: cause } : IDLE);
      if (!(cause instanceof ApiError)) throw cause;
    } finally {
      isTaken.current = false;
    }
  }

  /** `isClosed`: pressing it now would do nothing, or only be refused again. */
  return { run, isRunning, isClosed: isRunning || wait !== null, error };
}
