"use client";

import { useEffectEvent, useLayoutEffect, useRef } from "react";
import type { Schema } from "@/lib/api/client";
import { eventText } from "@/lib/copy/events";
import { firstName } from "@/lib/copy/orders";
import { clock } from "@/lib/format";
import { play } from "@/lib/motion/play";
import { useBefore } from "@/lib/motion/use-before";

type Event = Schema<"OrderEvent">;
type EventLogProps = {
  events: Event[];
  order: Pick<Schema<"Order">, "customer" | "hold_until" | "resolution">;
  now: Date;
};

/** Every change of an order leaves a line here. Nothing in it is ever taken back. */
export function EventLog({ events, order: { customer, hold_until, resolution }, now }: EventLogProps) {
  const [before] = useBefore(events.length, Object.is);
  const first = before ?? events.length;
  // A prepared message is still on its way up when its line is written.
  const pause = events[first]?.type === "message_sent" ? 240 : 120;
  const about = {
    firstName: firstName(customer.name),
    holdUntil: hold_until,
    now,
    wasHeld: resolution !== "not_held",
  };
  return (
    <ol aria-label="What happened" className="grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-3 [--gap:6px] short:[--gap:2px]">
      {events.map((event, i) => (
        <Line
          key={i}
          at={event.at}
          time={clock(event.at, now)}
          text={eventText(event, about)}
          delay={i < first ? null : pause + (i - first) * 80}
        />
      ))}
    </ol>
  );
}

/** `delay`: how long a line that is new waits before it is written. Null when it was there already. */
type LineProps = { at: string; time: string; text: string; delay: number | null };

function Line({ at, time, text, delay }: LineProps) {
  const clockTime = useRef<HTMLTimeElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const words = useRef<HTMLSpanElement>(null);

  const write = useEffectEvent(() => {
    if (delay === null) return;
    void play(clockTime.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay });
    void play(dot.current, [{ transform: "scale(0)" }, { transform: "none" }], { duration: 200, delay });
    const pull = [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }];
    void play(words.current, pull, { duration: 220, delay: delay + 40 });
  });
  useLayoutEffect(() => write(), []);

  return (
    <li className="group col-span-3 grid grid-cols-subgrid pb-(--gap)">
      <time ref={clockTime} dateTime={at} data-slot="log-time" className="text-small leading-6 text-caption">
        {time}
      </time>
      <span className="relative">
        <span ref={dot} data-slot="log-dot" className="mt-1.75 block size-2.5 bg-ink" />
        <span className="absolute top-5 bottom-[calc(-5px-var(--gap))] left-1 w-0.5 bg-hairline group-last:hidden" />
      </span>
      <span ref={words} data-slot="log-text">
        {text}
      </span>
    </li>
  );
}
