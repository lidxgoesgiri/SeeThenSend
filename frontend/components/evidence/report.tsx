"use client";

import "@/styles/scenes/measurements.css";
import { useRef } from "react";
import type { Measures } from "@/lib/evidence";
import { order } from "@/lib/motion/order";
import { useSeen } from "@/lib/motion/use-seen";

type ReportProps = {
  groups: Measures[];
  /** Said instead of a number that would come from too little. */
  missing: string;
};

/** Names, numbers and bars. A line passes over them once, when they are seen, and every bar grows as it is passed. */
export function Report({ groups, missing }: ReportProps) {
  const panel = useRef<HTMLDivElement>(null);
  const isSeen = useSeen(panel);
  const lines = groups.flatMap(({ rows }) => rows);
  const isBusy = lines.some(({ value }) => value === undefined);
  const scan = isSeen ? "passes" : "waiting";

  return (
    <div
      ref={panel}
      data-slot="report"
      data-scan={isBusy ? undefined : scan}
      aria-busy={isBusy}
      className="report relative overflow-hidden bg-paper"
      // The titles take up room too, so the line needs time for them.
      style={order(undefined, lines.length + groups.length)}
    >
      <span className="scan" />
      {groups.map(({ title, amount, rows }, i) => (
        <div key={title}>
          <div className="flex min-h-11 items-end justify-between gap-4 px-4 pt-3 pb-1.5 text-small md:px-5">
            <h3 className="font-bold">{title}</h3>
            <p className="shrink-0 text-caption">{amount}</p>
          </div>
          <dl>
            {rows.map((row) => {
              const { name, value, part, note } = row;
              return (
                <div
                  key={name}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-t border-hairline px-4 py-3.5 md:px-5"
                  style={order(lines.indexOf(row) + i + 1)}
                >
                  <dt>{name}</dt>
                  {value === undefined && <dd className="h-4 w-12 self-center bg-photo" />}
                  {value === null && <dd className="col-span-2 text-caption">{missing}</dd>}
                  {value && <dd className="font-bold">{value}</dd>}
                  {part !== undefined && (
                    <dd aria-hidden className="col-span-2 mt-2.5 h-2 bg-photo">
                      {value && <span className="bar block h-full bg-ink" style={{ scale: `${part} 1` }} />}
                    </dd>
                  )}
                  {note && <dd className="col-span-2 mt-1 text-small text-caption">{note}</dd>}
                </div>
              );
            })}
          </dl>
        </div>
      ))}
    </div>
  );
}
