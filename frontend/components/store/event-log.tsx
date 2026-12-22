import type { Schema } from "@/lib/api/client";
import { eventText } from "@/lib/copy/events";
import { firstName } from "@/lib/copy/orders";
import { clock } from "@/lib/format";

type EventLogProps = {
  events: Schema<"OrderEvent">[];
  order: Pick<Schema<"Order">, "customer" | "hold_until">;
  now: Date;
};

/** Every change of an order leaves a line here. Nothing in it is ever taken back. */
export const EventLog = ({ events, order: { customer, hold_until }, now }: EventLogProps) => (
  <ol aria-label="What happened" className="grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-3 [--gap:6px] short:[--gap:2px]">
    {events.map((event, i) => (
      <li key={i} className="group col-span-3 grid grid-cols-subgrid pb-(--gap)">
        <time dateTime={event.at} className="text-small leading-6 text-caption">
          {clock(event.at, now)}
        </time>
        <span className="relative">
          <span className="mt-1.75 block size-2.5 bg-ink" />
          <span className="absolute top-5 bottom-[calc(-5px-var(--gap))] left-1 w-0.5 bg-hairline group-last:hidden" />
        </span>
        <span>{eventText(event, { firstName: firstName(customer.name), holdUntil: hold_until, now })}</span>
      </li>
    ))}
  </ol>
);
