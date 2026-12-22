"use client";

import { useId, useLayoutEffect, useRef, type Ref } from "react";
import { Loading } from "@/components/loading";
import { Picture } from "@/components/proof/picture";
import { labelOf } from "@/components/proof/label";
import type { Schema } from "@/lib/api/client";
import { firstName, storeStatus } from "@/lib/copy/orders";
import { summaryText } from "@/lib/copy/summary";
import { play } from "@/lib/motion/play";
import { boardAddress, groupOf, inOrder, type Tab } from "@/lib/store";
import { cn } from "@/lib/utils";
import { BoardLink } from "./board-link";
import { useSummary } from "./store-data";

type Order = Schema<"Order">;

const TABS: { id: Tab; name: string }[] = [
  { id: "all", name: "All" },
  { id: "your-turn", name: "Your turn" },
  { id: "waiting", name: "Waiting" },
  { id: "done", name: "Done" },
];

const NOTHING = {
  all: "No orders yet.",
  "your-turn": "Nothing needs you right now.",
  waiting: "Nobody is deciding right now.",
  done: "Nothing finished yet.",
} satisfies Record<Tab, string>;

const inTab = (orders: Order[], tab: Tab) => (tab === "all" ? orders : orders.filter((order) => groupOf(order) === tab));

type OrderListProps = {
  Title: "h1" | "h2";
  titleRef: Ref<HTMLHeadingElement>;
  /** Undefined until they are read. */
  orders: Order[] | undefined;
  tab: Tab;
  /** The order in the address. It stays open when another tab is chosen. */
  openId: string | null;
  /** The order next to the list. */
  shownId: string | null;
  className?: string;
};

export function OrderList({ Title, titleRef, orders, tab, openId, shownId, className }: OrderListProps) {
  const titleId = useId();
  const rows = orders && inOrder(inTab(orders, tab));
  return (
    <section aria-labelledby={titleId} className={cn("@container grid content-start gap-3", className)}>
      <Title id={titleId} ref={titleRef} tabIndex={-1} className="justify-self-start text-screen">
        Orders
      </Title>
      <Summary orders={orders} />
      <nav aria-label="Which orders" className="flex">
        {TABS.map(({ id, name }) => (
          <BoardLink
            key={id}
            href={boardAddress(openId, id)}
            aria-current={id === tab ? "page" : undefined}
            className="inline-flex min-h-11 items-center px-2.5 text-small font-medium whitespace-nowrap no-underline aria-[current]:bg-ink aria-[current]:text-paper"
          >
            {name} {orders && inTab(orders, id).length}
          </BoardLink>
        ))}
      </nav>
      {rows ? <Rows rows={rows} tab={tab} shownId={shownId} /> : <EmptyRows />}
    </section>
  );
}

/** As long as the sentence every new store starts with, so that nothing below it moves when it arrives. */
const TYPICAL = summaryText({
  messages_sent: 5,
  answered: 2,
  median_minutes_to_answer: 18,
  dispatches_avoided: 1,
  avoided_cost_inr: 160,
  rto_cost_inr: 160,
});

function Summary({ orders }: Pick<OrderListProps, "orders">) {
  const summary = useSummary(orders);
  const text = summary ? summaryText(summary) : TYPICAL;
  return (
    text && (
      <p className={cn("text-small", !summary && "invisible")}>
        {/* A number stays with what it counts. */}
        {text.replaceAll(/(?<=\d) /g, "\u00a0")} <span className="text-caption">Example data</span>
      </p>
    )
  );
}

type RowsProps = { rows: Order[]; tab: Tab; shownId: string | null };

function Rows({ rows, tab, shownId }: RowsProps) {
  const list = useSlides(rows, tab);
  const bar = useBar(shownId);
  if (rows.length === 0) return <p>{NOTHING[tab]}</p>;
  const areTryOns = rows.every(({ picture }) => picture.kind !== "garment");
  return (
    <>
      <p className="text-small text-caption">Pictures are AI-generated{areTryOns && " try-ons"}.</p>
      <ul ref={list} className="relative border-t border-hairline">
        {rows.map((order) => (
          <OrderRow key={order.id} order={order} tab={tab} bar={order.id === shownId ? bar : null} />
        ))}
      </ul>
    </>
  );
}

/** Orders that changed places slide to where they stand now. Another tab moves none of them. */
function useSlides(rows: Order[], tab: Tab) {
  const list = useRef<HTMLUListElement>(null);
  const last = useRef<{ tab: Tab; tops: Map<string, number> }>(null);

  useLayoutEffect(() => {
    const items = [...(list.current?.children ?? [])].filter((item) => item instanceof HTMLElement);
    const tops = new Map(rows.map(({ id }, place) => [id, items[place]?.offsetTop ?? 0]));
    const before = last.current?.tab === tab ? last.current.tops : null;
    last.current = { tab, tops };
    rows.forEach(({ id }, place) => {
      const way = (before?.get(id) ?? NaN) - (tops.get(id) ?? NaN);
      if (!way) return;
      const slide = [{ transform: `translateY(${way}px)` }, { transform: "none" }];
      void play(items[place] ?? null, slide, { duration: 320 });
    });
  });
  return list;
}

/** The bar next to the open order. It is carried along by its row, and it slides over when another order is opened. */
function useBar(shownId: string | null) {
  const bar = useRef<HTMLSpanElement>(null);
  const last = useRef<{ id: string | null; top: number | undefined }>(null);

  useLayoutEffect(() => {
    const top = bar.current?.parentElement?.offsetTop;
    const from = last.current;
    last.current = { id: shownId, top };
    if (!from || from.id === shownId || from.top === undefined || top === undefined || from.top === top) return;
    const slide = [{ transform: `translateY(${from.top - top}px)` }, { transform: "none" }];
    void play(bar.current, slide, { duration: 320 });
  });
  return bar;
}

type OrderRowProps = {
  order: Order;
  tab: Tab;
  /** Only for the order that is open. */
  bar: Ref<HTMLSpanElement> | null;
};

function OrderRow({ order, tab, bar }: OrderRowProps) {
  const { id, product, current_variant, customer, picture } = order;
  const { look, text } = storeStatus(order);
  return (
    // The order that somebody is working on passes over the others, not behind them.
    <li data-slot="row" className={cn("relative border-b border-hairline bg-paper", bar !== null && "z-1")}>
      <BoardLink
        href={boardAddress(id, tab)}
        aria-current={bar !== null || undefined}
        className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-3 gap-y-1.5 p-3 pl-4.5 no-underline hover:[&_b]:underline @xl:grid-cols-[56px_minmax(0,1fr)_auto] @xl:items-center"
      >
        <span className="relative row-span-2 aspect-3/4 bg-photo @xl:row-span-1">
          <Picture image={picture.image} />
        </span>
        <span className="grid gap-0.5">
          <b className="leading-tight underline-offset-4">{product.title}</b>
          <span className="text-small text-caption">
            {current_variant.color_name} · {firstName(customer.name)}, {customer.city}
          </span>
        </span>
        <span className={cn(labelOf(look), "justify-self-start")}>{text}</span>
      </BoardLink>
      {bar && <span ref={bar} aria-hidden data-slot="bar" className="absolute inset-y-0 left-0 z-10 w-1.5 bg-ink" />}
    </li>
  );
}

const EmptyRows = () => (
  <Loading label="Loading your orders">
    <div className="mt-8 border-t border-hairline">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex gap-3 border-b border-hairline bg-paper p-3 pl-4.5">
          <div className="aspect-3/4 w-14 bg-photo" />
          <div className="grid flex-1 content-start gap-2">
            <div className="h-5 w-3/5 bg-photo" />
            <div className="h-4 w-2/5 bg-photo" />
          </div>
        </div>
      ))}
    </div>
  </Loading>
);
