import { expect, test } from "vitest";
import type { Schema } from "@/lib/api/client";
import { measures } from "@/lib/evidence";

const evidence: Schema<"TryOnEvidence"> = {
  latency: { n: 34, excluded: 1, p50_ms: 21_400, p95_ms: 38_000, min_ms: 11_600, max_ms: 61_000 },
  colour: { n: 32, median_de00: 3.1, match: 30, shifted: 2, unmeasured: 1, threshold_de00: 8 },
  outcomes: { ready: 32, failed: { "engine-failed": 1, "photo-rejected": 1 } },
  updated_at: "2026-12-22T10:00:00Z",
};
const rows = (changed: Partial<Schema<"TryOnEvidence">> = {}) =>
  measures({ ...evidence, ...changed }).flatMap((group) => group.rows.map(({ name, value }) => [name, value]));

test("the measurements in words, with the number of runs behind them", () => {
  expect(rows()).toEqual([
    ["Fastest", "12 s"],
    ["Half ready in", "21 s"],
    ["95 of 100 within", "38 s"],
    ["Kept the colour", "30 of 32"],
    ["Did not finish", "2 of 34"],
  ]);
  expect(measures(evidence).map(({ runs }) => runs)).toEqual([34, 34]);
});

test("a bar is as long as its share: of the slowest of the three, or of all runs", () => {
  const parts = measures(evidence).flatMap((group) => group.rows.map(({ part }) => Number(part?.toFixed(3))));
  expect(parts).toEqual([0.305, 0.563, 1, 0.938, 0.059]);
});

test("too few runs are not a number", () => {
  const few = {
    latency: { n: 4, excluded: 0, p50_ms: null, p95_ms: null, min_ms: 12_000, max_ms: 30_000 },
    colour: { ...evidence.colour, n: 4, match: 4, shifted: 0 },
    outcomes: { ready: 4, failed: {} },
  };
  expect(rows(few).map(([, value]) => value)).toEqual([null, null, null, null, null]);
});

test("nothing is claimed before the server has answered", () => {
  const waiting = measures(undefined);
  expect(waiting.map(({ runs }) => runs)).toEqual([undefined, undefined]);
  expect(waiting.flatMap((group) => group.rows.map(({ value }) => value))).toEqual(Array(5).fill(undefined));
});
