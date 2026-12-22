"use client";

import "@/styles/scenes/measurements.css";
import Link from "next/link";
import useSWR from "swr";
import { api, type ApiError, type Schema } from "@/lib/api/client";
import { measures } from "@/lib/evidence";
import { order } from "@/lib/motion/order";

/** Asked for as soon as the page opens, which also wakes the database for whoever tries the demo next. */
export function Measurements() {
  const { data, error } = useSWR<Schema<"TryOnEvidence">, ApiError>("evidence/tryons", api.tryOnEvidence);
  const groups = measures(data);
  const lines = groups.reduce((sum, { rows }) => sum + rows.length + 1, 0);
  let line = 0;

  return (
    <section id="meas" className="bg-photo px-(--side) py-(--section)">
      <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] xl:gap-14">
        <div className="grid gap-4.5">
          <h2 data-enter="" className="max-w-[16ch] text-section">
            Measured, including what went wrong.
          </h2>
          <p className="max-w-[40ch]">Every number says how many runs it comes from.</p>
          <Link
            href="/evidence"
            className="inline-flex min-h-11 items-center justify-self-start font-medium underline-offset-4"
          >
            See all measurements
          </Link>
        </div>
        <div className="measured relative overflow-hidden bg-paper" aria-busy={!data && !error} style={order(undefined, lines)}>
          <span className="scan" />
          {!data && error ? (
            <p className="px-4 py-5 md:px-5">We can&apos;t read the measurements right now.</p>
          ) : (
            groups.map(({ title, amount, rows }) => {
              line += 1;
              return (
                <div key={title}>
                  <div className="flex min-h-11 items-end justify-between gap-4 px-4 pb-1.5 text-small md:px-5">
                    <h3 className="font-bold">{title}</h3>
                    <p className="text-caption">{amount}</p>
                  </div>
                  <dl>
                    {rows.map(({ name, value, part }) => (
                      <div
                        key={name}
                        className="grid min-h-14 grid-cols-[8.75rem_minmax(0,1fr)_4.5rem] items-center gap-3 border-t border-hairline px-4 md:px-5 lg:gap-5"
                        style={order(line++)}
                      >
                        <dt>{name}</dt>
                        <dd className="col-span-2 grid grid-cols-subgrid items-center">
                          {value === undefined && <span className="h-2 bg-photo" />}
                          {value === null && <span className="col-span-2 text-caption">Not enough runs yet.</span>}
                          {value && (
                            <>
                              <span className="h-2 bg-photo">
                                <span className="bar block h-full bg-ink" style={{ scale: `${part} 1` }} />
                              </span>
                              <b className="value text-right">{value}</b>
                            </>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
