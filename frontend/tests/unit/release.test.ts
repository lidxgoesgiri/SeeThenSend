import { expect, test } from "vitest";
import { releaseProblems } from "@/lib/release";

const good = { BACKEND_URL: "https://api.example.test", PROXY_SECRET: "s".repeat(32), NEXT_PUBLIC_API_MODE: "live" };

test("a complete live build may go out", () => {
  expect(releaseProblems(good)).toEqual([]);
});

test.each([
  ["example data", { NEXT_PUBLIC_API_MODE: "fixtures" }],
  ["no backend", { BACKEND_URL: "" }],
  ["a short secret", { PROXY_SECRET: "short" }],
])("a build with %s may not", (_, change) => {
  expect(releaseProblems({ ...good, ...change })).toHaveLength(1);
});
