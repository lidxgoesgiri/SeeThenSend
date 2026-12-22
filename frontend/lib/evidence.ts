import type { Schema } from "./api/client";

/** Fewer runs than this say more about chance than about the service. The backend draws the line at the same place. */
export const ENOUGH_RUNS = 5;

export const inSeconds = (ms: number) => `${Math.round(ms / 1000)} s`;

export const failedRuns = ({ outcomes }: Schema<"TryOnEvidence">) =>
  Object.values(outcomes.failed).reduce((sum, amount) => sum + amount, 0);

type Measure = {
  name: string;
  /** Missing until the server has answered, and null where there are too few runs. */
  value: string | null | undefined;
  /** The length of its bar, from 0 to 1. */
  part?: number;
};
type Measures = { title: string; runs: number | undefined; rows: Measure[] };

/** The five numbers of the home page. The first three share a scale, the other two are parts of a whole. */
export function measures(evidence: Schema<"TryOnEvidence"> | undefined): Measures[] {
  const { latency, colour } = evidence ?? {};
  const failed = evidence && failedRuns(evidence);
  const runs = evidence && evidence.outcomes.ready + failedRuns(evidence);

  const time = (name: string, ms: number | null | undefined): Measure => {
    const slowest = latency?.p95_ms;
    if (!latency) return { name, value: undefined };
    if (latency.n < ENOUGH_RUNS || ms == null || !slowest) return { name, value: null };
    return { name, value: inSeconds(ms), part: ms / slowest };
  };
  const share = (name: string, some: number | undefined, all: number | undefined): Measure => {
    if (some === undefined || all === undefined) return { name, value: undefined };
    return all < ENOUGH_RUNS ? { name, value: null } : { name, value: `${some} of ${all}`, part: some / all };
  };

  return [
    {
      title: "Until the picture is there",
      runs: latency?.n,
      rows: [
        time("Fastest", latency?.min_ms),
        time("Half ready in", latency?.p50_ms),
        time("95 of 100 within", latency?.p95_ms),
      ],
    },
    {
      title: "What came out",
      runs,
      rows: [share("Kept the colour", colour?.match, colour?.n), share("Did not finish", failed, runs)],
    },
  ];
}
