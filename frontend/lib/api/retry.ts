import { ApiError } from "./client";

const PASSING: ReadonlySet<ApiError["type"]> = new Set([
  "offline",
  "/problems/internal",
  "/problems/database-unavailable",
]);

/** How long to wait before a failed read is tried again, or null when asking again would change nothing. */
export function retryDelay(error: unknown, tries: number): number | null {
  if (!(error instanceof ApiError)) return null;
  if (error.type === "/problems/rate-limited") return (error.problem?.retry_after ?? 60) * 1000;
  return PASSING.has(error.type) && tries <= 5 ? 1000 * 2 ** (tries - 1) : null;
}
