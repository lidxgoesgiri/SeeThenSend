"use client";

import { ArrowLeft } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { ProblemPage } from "@/components/problem-notice";
import { Button } from "@/components/ui/button";
import { boardAddress, firstToOpen, orderIn, tabIn, type Tab } from "@/lib/store";
import { useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";
import { BoardLink } from "./board-link";
import { DemoGuide } from "./demo-guide";
import { EmptyDetail, OrderDetail } from "./order-detail";
import { OrderList } from "./order-list";
import { StartStore } from "./start-store";
import { useOrders } from "./store-data";

/** The server does not know what stands behind the question mark, so its page starts with every order. */
export const Board = () => (
  <Suspense fallback={<BoardAt tab="all" />}>
    <BoardAtAddress />
  </Suspense>
);

const BoardAtAddress = () => <BoardAt tab={tabIn(useSearchParams().get("tab"))} />;

type BoardAtProps = { tab: Tab };

/** The orders, one of them open, and the phone of its shopper. A narrower screen gives up the list, then the phone. */
function BoardAt({ tab }: BoardAtProps) {
  const openId = orderIn(usePathname());
  const { orders, error, reload } = useOrders();
  const [firstId, setFirstId] = useState<string | null>(null);
  const hasList = useMedia("(min-width: 80rem)");
  const hasPhone = useMedia("(min-width: 64rem)");
  const listTitle = useRef<HTMLHeadingElement>(null);
  const orderTitle = useRef<HTMLHeadingElement>(null);

  // Chosen once: preparing its message must not open the next order.
  const first = firstId === null && orders ? firstToOpen(orders) : undefined;
  if (first) setFirstId(first.id);
  const shownId = openId ?? (hasList ? firstId : null);
  const row = orders?.find(({ id }) => id === shownId);

  const title = openId ? `Order ${row?.number ?? ""}`.trimEnd() : "Orders";
  useEffect(() => {
    document.title = `${title} · SeeThenSend`;
  }, [title]);

  const lastOpenId = useRef(openId);
  useEffect(() => {
    if (lastOpenId.current === openId) return;
    lastOpenId.current = openId;
    (openId ? orderTitle : listTitle).current?.focus();
  }, [openId]);

  if (error && !orders) {
    return (
      <div className="mx-auto max-w-400 lg:px-2">
        <ProblemPage error={error} side="store">
          {error.type === "/problems/unauthorized" ? (
            <StartStore>Start a new one</StartStore>
          ) : (
            <Button onClick={reload}>Try again</Button>
          )}
        </ProblemPage>
      </div>
    );
  }
  return (
    <div
      className={cn(
        "mx-auto grid max-w-400 grid-cols-1 gap-x-6 gap-y-2 px-4 pt-5 pb-6 [--pane:max(560px,calc(100svh-134px))] lg:grid-rows-[auto_1fr] lg:px-6 xl:grid-cols-[360px_minmax(0,1fr)_390px]",
        openId && "lg:max-xl:grid-cols-[minmax(0,1fr)_390px]",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-6 self-end max-xl:pb-2 xl:col-start-2 xl:row-start-1">
        {openId && (
          <BoardLink
            href={boardAddress(null, tab)}
            className="inline-flex min-h-11 items-center gap-2 text-small font-medium underline-offset-4 xl:hidden"
          >
            <ArrowLeft aria-hidden className="size-4" />
            All orders
          </BoardLink>
        )}
        <DemoGuide />
      </div>
      <OrderList
        Title={openId ? "h2" : "h1"}
        titleRef={listTitle}
        orders={orders}
        tab={tab}
        openId={openId}
        shownId={shownId}
        className={cn("xl:row-span-2 xl:row-start-1", openId && "max-xl:hidden")}
      />
      {shownId ? (
        <OrderDetail
          key={shownId}
          id={shownId}
          row={row}
          listHref={boardAddress(null, tab)}
          Title={openId ? "h1" : "h2"}
          titleRef={orderTitle}
          hasPhone={hasPhone}
        />
      ) : (
        !orders && <EmptyDetail className="max-xl:hidden" />
      )}
    </div>
  );
}
