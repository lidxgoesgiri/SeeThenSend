import type { Schema } from "../api/client";
import { count, rupees } from "../format";

type Counted = Pick<
  Schema<"Summary">,
  "messages_sent" | "answered" | "median_minutes_to_answer" | "dispatches_avoided" | "avoided_cost_inr" | "rto_cost_inr"
>;

function usually(minutes: number): string {
  if (minutes < 1) return "within a minute";
  return `after ${minutes < 120 ? count(Math.round(minutes), "minute") : count(Math.round(minutes / 60), "hour")}`;
}

/** What the messages changed. What was not counted yet is left out, and a saving never comes without its assumption. */
export function summaryText({
  messages_sent,
  answered,
  median_minutes_to_answer: median,
  dispatches_avoided,
  avoided_cost_inr,
  rto_cost_inr,
}: Counted): string {
  const sentences: string[] = [];
  if (messages_sent > 0) {
    const time = median === null ? "" : `, usually ${usually(median)}`;
    sentences.push(`${answered} of ${count(messages_sent, "message")} answered${time}.`);
  }
  if (dispatches_avoided > 0) {
    const assumption = `if a refused parcel costs ${rupees(rto_cost_inr)}`;
    const saved = avoided_cost_inr > 0 ? `, about ${rupees(avoided_cost_inr)} saved ${assumption}` : "";
    sentences.push(`${count(dispatches_avoided, "parcel")} not sent${saved}.`);
  }
  return sentences.join(" ");
}
