import { expect, test } from "vitest";
import type { Schema } from "@/lib/api/client";
import { colour, failures, measures, speed, study } from "@/lib/evidence";

const evidence: Schema<"TryOnEvidence"> = {
  latency: { n: 34, excluded: 1, p50_ms: 21_400, p95_ms: 38_000, min_ms: 11_600, max_ms: 61_000 },
  colour: { n: 32, median_de00: 3.1, match: 30, shifted: 2, shortened: 1, unmeasured: 1, threshold_de00: 8 },
  outcomes: { ready: 32, failed: { "engine-failed": 1, "photo-rejected": 1 } },
  updated_at: "2026-12-22T10:00:00Z",
};
const rows = (changed: Partial<Schema<"TryOnEvidence">> = {}) =>
  measures({ ...evidence, ...changed }).flatMap((group) => group.rows.map(({ name, value }) => [name, value]));

test("the measurements in words, with the number of runs behind them", () => {
  expect(rows()).toEqual([
    ["Fastest", "12\u00a0s"],
    ["Half ready in", "21\u00a0s"],
    ["Slowest", "61\u00a0s"],
    ["Kept the colour", "30 of 32"],
    ["Did not finish", "2 of 34"],
  ]);
  expect(measures(evidence).map(({ amount }) => amount)).toEqual(["34 runs", "34 runs"]);
});

test("a bar is as long as its share: of the slowest, or of all runs", () => {
  const parts = measures(evidence).flatMap((group) => group.rows.map(({ part }) => Number(part?.toFixed(3))));
  expect(parts).toEqual([0.19, 0.351, 1, 0.938, 0.059]);
});

test("too few runs are not a number", () => {
  const few = {
    latency: { n: 4, excluded: 0, p50_ms: null, p95_ms: null, min_ms: 12_000, max_ms: 30_000 },
    colour: { ...evidence.colour, n: 4, match: 4, shifted: 0, shortened: 0 },
    outcomes: { ready: 4, failed: {} },
  };
  expect(rows(few).map(([, value]) => value)).toEqual([null, null, null, null, null]);
});

test("nothing is claimed before the server has answered", () => {
  const waiting = measures(undefined);
  expect(waiting.map(({ amount }) => amount)).toEqual([undefined, undefined]);
  expect(waiting.flatMap((group) => group.rows.map(({ value }) => value))).toEqual(Array(5).fill(undefined));
});

const values = ({ rows }: { rows: { name: string; value: unknown }[] }) => rows.map(({ name, value }) => [name, value]);
const nothing: Schema<"TryOnEvidence"> = {
  latency: { n: 0, excluded: 0, p50_ms: null, p95_ms: null, min_ms: null, max_ms: null },
  colour: { n: 0, median_de00: null, match: 0, shifted: 0, shortened: 0, unmeasured: 0, threshold_de00: 8 },
  outcomes: { ready: 0, failed: {} },
  updated_at: null,
};

test("how long it takes, on one scale up to the slowest", () => {
  const found = speed(evidence);
  expect(found.finding).toBe("Half were ready in 21\u00a0s, 95 of 100 within 38\u00a0s.");
  expect(found.amount).toBe("34 runs");
  expect(values(found)).toEqual([
    ["Fastest", "12\u00a0s"],
    ["Half ready in", "21\u00a0s"],
    ["95 of 100 within", "38\u00a0s"],
    ["Slowest", "61\u00a0s"],
    ["Left out", "1"],
  ]);
  expect(found.rows.map(({ part }) => part && Number(part.toFixed(2)))).toEqual([0.19, 0.35, 0.62, 1, undefined]);
});

test("95 of 100 is not said of fewer than twenty", () => {
  const some = { n: 19, excluded: 0, p50_ms: 22_000, p95_ms: 22_900, min_ms: 19_400, max_ms: 23_100 };
  const found = speed({ ...evidence, latency: some });
  expect(found.finding).toBe("Half were ready in 22\u00a0s, the slowest in 23\u00a0s.");
  expect(values(found)[2]).toEqual(["95 of 100 within", null]);
  expect(values(speed({ ...evidence, latency: { ...some, n: 20 } }))[2]).toEqual(["95 of 100 within", "23\u00a0s"]);
});

test("how well the colour was kept", () => {
  const found = colour(evidence);
  expect(found.finding).toBe("30 of 32 kept the garment's colour.");
  expect(found.amount).toBe("32 runs");
  expect(values(found)).toEqual([
    ["Kept the colour", "30"],
    ["Another colour", "2"],
    ["Sleeves too short", "1"],
    ["Half differ by less than", "3.1\u00a0ΔE00"],
    ["Set aside above", "8.0\u00a0ΔE00"],
    ["Could not be measured", "1"],
  ]);
});

test("what failed, the most frequent first, in words", () => {
  const found = failures({ ...evidence, outcomes: { ready: 31, failed: { "result-lost": 1, "photo-rejected": 2 } } });
  expect(found.finding).toBe("3 of 34 did not finish.");
  expect(values(found)).toEqual([
    ["Finished", "31"],
    ["Photo not accepted", "2"],
    ["Finished, but the picture could not be fetched", "1"],
  ]);
  expect(failures({ ...evidence, outcomes: { ready: 34, failed: {} } }).finding).toBe("All 34 finished.");
});

test("too few runs are counted, and nothing more is said about them", () => {
  const few = { ...nothing, latency: { ...nothing.latency, n: 1, min_ms: 12_000, max_ms: 12_000 }, outcomes: { ready: 1, failed: {} } };
  expect(speed(few).finding).toBe("1 run so far, too few to say how long it takes.");
  expect(speed(few).rows.map(({ value }) => value)).toEqual([null, null, null, null, "0"]);
  expect(failures(few).finding).toBe("1 run so far, too few to say how often one fails.");
  expect(colour({ ...few, colour: { ...nothing.colour, n: 4, match: 4 } }).finding).toBe(
    "4 runs so far, too few to say how well the colour is kept.",
  );
  expect([speed, colour, failures].map((part) => part(nothing).finding)).toEqual([
    "No try-on has been timed yet.",
    "No colour has been measured yet.",
    "No try-on has been made yet.",
  ]);
  expect(speed({ ...nothing, latency: { ...nothing.latency, excluded: 8 } }).finding).toBe("No time is exact enough to count yet.");
  for (const part of [speed, colour, failures]) expect(part(undefined).finding).toBeUndefined();
});

const arm = { answers: 20, send: 12, swap: 5, cancel: 3, mean_sureness: 4.3 };
const results: Schema<"StudyResults"> = {
  ready: true,
  consent: { version: "2026-12-22", text: "…" },
  ends_at: "2026-12-29T12:00:00Z",
  people_started: 12,
  people_completed: 10,
  arms: { text: { ...arm, mean_sureness: 3.9 }, listing: arm, worn: { ...arm, mean_sureness: 6.1 } },
  comparisons: [
    { a: "worn", b: "listing", mean_difference: 1.8, ci95: [1.2, 2], people: 10 },
    { a: "worn", b: "text", mean_difference: 2.2, ci95: [-0.1, 3.4], people: 10 },
  ],
  enough_people: true,
};

const before = new Date("2026-12-23T00:00:00Z");
const after = new Date("2026-12-30T00:00:00Z");

test("what the study found, in the words its interval allows", () => {
  const found = (mean_difference: number, ci95: [number, number]) =>
    study({ ...results, comparisons: [{ a: "worn", b: "listing", mean_difference, ci95, people: 10 }] }, after).finding;
  expect(found(1.8, [1.2, 2])).toBe("People were 1.8 points surer with the garment worn than with the shop photo.");
  expect(found(-1, [-1.9, -0.2])).toBe("People were 1.0 points less sure with the garment worn than with the shop photo.");
  expect(found(0.4, [-0.3, 1.1])).toBe("No clear difference between the garment worn and the shop photo.");
  expect(found(0.4, [0, 1.1])).toBe("No clear difference between the garment worn and the shop photo.");
});

test("the three kinds of message, and the differences with their intervals", () => {
  const { amount, rows, differences } = study(results, before);
  expect(amount).toBe("10 people");
  expect(rows.map(({ name, value, note }) => [name, value, note])).toEqual([
    ["No picture", "3.9", "20 answers: 12 send it, 5 another colour, 3 cancel"],
    ["The shop photo", "4.3", "20 answers: 12 send it, 5 another colour, 3 cancel"],
    ["The garment worn", "6.1", "20 answers: 12 send it, 5 another colour, 3 cancel"],
  ]);
  expect(rows.map(({ part }) => Number(part?.toFixed(2)))).toEqual([0.48, 0.55, 0.85]);
  expect(differences.map(({ name, value, note }) => [name, value, note])).toEqual([
    ["Worn instead of the shop photo", "+1.80", "95% interval 1.20 to 2.00"],
    ["Worn instead of no picture", "+2.20", "95% interval −0.10 to 3.40, so no clear difference"],
  ]);
});

test("a study with too few people compares nothing", () => {
  const early = { ...results, people_completed: 4, comparisons: [], enough_people: false };
  expect(study(early, before).finding).toBe("4 of 10 people so far. We compare at 10.");
  expect(study(early, before).rows.map(({ value }) => value)).toEqual([null, null, null]);
  expect(study(early, before).differences).toEqual([]);
  expect(study(early, after).finding).toBe("4 people answered all six orders. We needed 10 to compare.");
  const none = { answers: 0, send: 0, swap: 0, cancel: 0, mean_sureness: null };
  const unopened = { ...early, ready: false, people_completed: 0, people_started: 0, arms: { text: none, listing: none, worn: none } };
  expect(study(unopened, before).finding).toBe("The study isn't open yet.");
  expect(study(unopened, before).rows.map(({ note }) => note)).toEqual(Array(3).fill(undefined));
  expect(study(unopened, after).finding).toBe("Nobody answered all six orders, so there is nothing to compare.");
  expect(study(undefined, before).finding).toBeUndefined();
});
