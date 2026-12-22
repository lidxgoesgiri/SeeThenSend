import { expect, test } from "vitest";
import { ApiError, type Schema } from "@/lib/api/client";
import { retryDelay } from "@/lib/api/retry";

const problem = (type: string, more: Partial<Schema<"Problem">> = {}) =>
  new ApiError({ type: `/problems/${type}` as Schema<"Problem">["type"], title: "t", status: 500, detail: "d", ...more });

test.each([new ApiError("offline"), problem("internal"), problem("database-unavailable")])(
  "what may pass by itself is asked again, ever later and five times at most",
  (error) => {
    expect([1, 2, 3, 4, 5, 6].map((tries) => retryDelay(error, tries))).toEqual([1000, 2000, 4000, 8000, 16_000, null]);
  },
);

test("after too many requests the server says how long to wait", () => {
  expect(retryDelay(problem("rate-limited", { retry_after: 42 }), 1)).toBe(42_000);
});

test.each([problem("not-found"), problem("unauthorized"), new Error("a mistake of ours")])(
  "%s does not change by asking again",
  (error) => {
    expect(retryDelay(error, 1)).toBeNull();
  },
);
