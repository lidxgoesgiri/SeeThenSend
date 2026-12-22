import type { Schema } from "../api/client";
import { count } from "../format";

const HOUR = 60;
const DAY = 24 * HOUR;
const WAITS = [5, 15, 30, HOUR, 2 * HOUR, 4 * HOUR, 12 * HOUR, DAY, 2 * DAY, 3 * DAY, 7 * DAY];

/** "24 hours", "2 days" */
export function waitText(minutes: number): string {
  if (minutes > DAY && minutes % DAY === 0) return count(minutes / DAY, "day");
  return minutes % HOUR === 0 ? count(minutes / HOUR, "hour") : count(minutes, "minute");
}

/** Every wait there is to choose from. A store that has another one keeps it. */
export const waitsWith = (minutes: number) => [...new Set([...WAITS, minutes])].toSorted((a, b) => a - b);

/** The end of "If nobody answers, …" */
export const NO_ANSWER = {
  keep: "keep holding and tell me",
  release: "send it anyway",
  cancel: "cancel it",
} satisfies Record<Schema<"Settings">["no_answer_action"], string>;
