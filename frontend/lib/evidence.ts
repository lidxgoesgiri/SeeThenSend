import type { Schema } from "./api/client";
import { FAILURE_NAME } from "./copy/tryon";
import { count } from "./format";

type Evidence = Schema<"TryOnEvidence">;
type Results = Schema<"StudyResults">;

/** Fewer than this say more about chance than about the service. The backend draws the lines at the same places. */
export const ENOUGH_RUNS = 5;
export const ENOUGH_PEOPLE = 10;

export type Measure = {
  name: string;
  /** Missing until the server has answered, and null where there is too little to go by. */
  value: string | null | undefined;
  /** The length of its bar, from 0 to 1, and 0 until the number is known. A number without one stands alone. */
  part?: number;
  note?: string;
};
export type Measures = {
  title: string;
  /** What the numbers come from: "34 runs". */
  amount: string | undefined;
  rows: Measure[];
};
type Finding = Measures & { finding: string | undefined };

/** The space does not break: "21" at the end of a line and "s" on the next could not be read. */
const inSeconds = (ms: number) => `${Math.round(ms / 1000)}\u00a0s`;
const runsOf = (n: number | undefined) => (n === undefined ? undefined : count(n, "run"));
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

const failedRuns = ({ outcomes }: Evidence) => Object.values(outcomes.failed).reduce((sum, amount) => sum + amount, 0);
const allRuns = (evidence: Evidence) => evidence.outcomes.ready + failedRuns(evidence);

/** The three or four times, all on the scale of the longest one that is shown. */
const time =
  (latency: Evidence["latency"] | undefined, longest: "p95_ms" | "max_ms") =>
  (name: string, ms: number | null | undefined): Measure => {
    if (!latency) return { name, value: undefined, part: 0 };
    const whole = latency[longest];
    if (latency.n < ENOUGH_RUNS || ms == null || !whole) return { name, value: null };
    return { name, value: inSeconds(ms), part: ms / whole };
  };

const tooFew = (runs: number, none: string, unsaid: string) =>
  runs === 0 ? none : `${count(runs, "run")} so far, too few to say ${unsaid}.`;

/** The five numbers of the home page. The first three share a scale, the other two are parts of a whole. */
export function measures(evidence: Evidence | undefined): Measures[] {
  const { latency, colour } = evidence ?? {};
  const runs = evidence && allRuns(evidence);
  const lasted = time(latency, "p95_ms");
  const share = (name: string, some: number | undefined, all: number | undefined): Measure => {
    if (some === undefined || all === undefined) return { name, value: undefined };
    return all < ENOUGH_RUNS ? { name, value: null } : { name, value: `${some} of ${all}`, part: some / all };
  };

  return [
    {
      title: "Until the picture is there",
      amount: runsOf(latency?.n),
      rows: [
        lasted("Fastest", latency?.min_ms),
        lasted("Half ready in", latency?.p50_ms),
        lasted("95 of 100 within", latency?.p95_ms),
      ],
    },
    {
      title: "What came out",
      amount: runsOf(runs),
      rows: [
        share("Kept the colour", colour?.match, colour?.n),
        share("Did not finish", evidence && failedRuns(evidence), runs),
      ],
    },
  ];
}

export function speed(evidence: Evidence | undefined): Finding {
  const latency = evidence?.latency;
  const { p50_ms: half, p95_ms: most } = latency ?? {};
  const none = latency?.excluded ? "No time is exact enough to count yet." : "No try-on has been timed yet.";
  const lasted = time(latency, "max_ms");
  return {
    finding:
      half != null && most != null
        ? `Half were ready in ${inSeconds(half)}, 95 of 100 within ${inSeconds(most)}.`
        : latency && tooFew(latency.n, none, "how long it takes"),
    title: "Until the picture is there",
    amount: runsOf(latency?.n),
    rows: [
      lasted("Fastest", latency?.min_ms),
      lasted("Half ready in", half),
      lasted("95 of 100 within", most),
      lasted("Slowest", latency?.max_ms),
      { name: "Left out", value: latency && String(latency.excluded) },
    ],
  };
}

export function colour(evidence: Evidence | undefined): Finding {
  const found = evidence?.colour;
  const known = found && found.n >= ENOUGH_RUNS ? found : null;
  const of = (name: string, some: number | undefined): Measure => {
    if (!found) return { name, value: undefined, part: 0 };
    return known && some !== undefined ? { name, value: String(some), part: some / known.n } : { name, value: null };
  };
  return {
    finding: known
      ? `${known.match} of ${known.n} kept the garment's colour.`
      : found && tooFew(found.n, "No colour has been measured yet.", "how well the colour is kept"),
    title: "How well the colour was kept",
    amount: runsOf(found?.n),
    rows: [
      of("Kept the colour", known?.match),
      of("Another colour", known?.shifted),
      { name: "Half differ by less than", value: found && (known?.median_de00?.toFixed(1) ?? null) },
      { name: "Set aside above", value: found?.threshold_de00.toFixed(1) },
      { name: "Could not be measured", value: found && String(found.unmeasured) },
    ],
  };
}

const failureName = (code: string) => Object.entries(FAILURE_NAME).find(([known]) => known === code)?.[1] ?? "Something else";

export function failures(evidence: Evidence | undefined): Finding {
  const title = "What came out";
  if (!evidence) return { finding: undefined, title, amount: undefined, rows: [{ name: "Finished", value: undefined, part: 0 }] };
  const runs = allRuns(evidence);
  const failed = failedRuns(evidence);
  const some = (name: string, amount: number): Measure => ({ name, value: String(amount), ...(runs && { part: amount / runs }) });
  const said = failed === 0 ? `All ${runs} finished.` : `${failed} of ${runs} did not finish.`;
  return {
    finding: runs < ENOUGH_RUNS ? tooFew(runs, "No try-on has been made yet.", "how often one fails") : said,
    title,
    amount: runsOf(runs),
    rows: [
      some("Finished", evidence.outcomes.ready),
      ...Object.entries(evidence.outcomes.failed)
        .sort(([, a], [, b]) => b - a)
        .map(([code, amount]) => some(failureName(code), amount)),
    ],
  };
}

const KINDS = [
  { kind: "text", name: "No picture" },
  { kind: "listing", name: "The shop photo" },
  { kind: "worn", name: "The garment worn" },
] as const;
const INSTEAD_OF = { listing: "Worn instead of the shop photo", text: "Worn instead of no picture" } as const;

/** "−0.30", with a sign that is as wide as a plus. */
const points = (amount: number, digits: number) => amount.toFixed(digits).replace("-", "−");

/** With zero in it, or at its edge, there may as well be no difference. */
const interval = ([low = 0, high = 0]: number[]) => ({
  isClear: low > 0 || high < 0,
  words: `95% interval ${points(low, 2)} to ${points(high, 2)}`,
});

function studyFinding({ ready, ends_at, people_completed: done, enough_people, comparisons }: Results, now: Date): string {
  const main = comparisons.find(({ b }) => b === "listing");
  if (enough_people && main) {
    if (!interval(main.ci95).isClear) return "No clear difference between the garment worn and the shop photo.";
    const sure = main.mean_difference > 0 ? "surer" : "less sure";
    const amount = points(Math.abs(main.mean_difference), 1);
    return `People were ${amount} points ${sure} with the garment worn than with the shop photo.`;
  }
  if (now >= new Date(ends_at)) {
    return done === 0
      ? "Nobody answered all six orders, so there is nothing to compare."
      : `${people(done)} answered all six orders. We needed ${ENOUGH_PEOPLE} to compare.`;
  }
  if (!ready) return "The study isn't open yet.";
  return `${done} of ${ENOUGH_PEOPLE} people so far. We compare at ${ENOUGH_PEOPLE}.`;
}

/** Averages are shown once they may be compared, because three numbers next to each other are a comparison. */
export function study(results: Results | undefined, now: Date): Finding & { differences: Measure[] } {
  return {
    finding: results && studyFinding(results, now),
    title: "How sure people were, from 1 to 7",
    amount: results && people(results.people_completed),
    rows: KINDS.map(({ kind, name }): Measure => {
      if (!results) return { name, value: undefined, part: 0 };
      const { answers, send, swap, cancel, mean_sureness: mean } = results.arms[kind];
      const said = `${count(answers, "answer")}: ${send} send it, ${swap} another colour, ${cancel} cancel`;
      const note = answers > 0 && { note: said };
      if (!results.enough_people || mean === null) return { name, value: null, ...note };
      return { name, value: mean.toFixed(1), part: (mean - 1) / 6, ...note };
    }),
    differences: (results?.comparisons ?? []).map(({ b, mean_difference: mean, ci95 }) => {
      const { isClear, words } = interval(ci95);
      return {
        name: INSTEAD_OF[b],
        value: `${mean > 0 ? "+" : ""}${points(mean, 2)}`,
        note: isClear ? words : `${words}, so no clear difference`,
      };
    }),
  };
}
