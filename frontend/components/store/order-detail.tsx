"use client";

import { useEffect, useEffectEvent, useState, type Ref } from "react";
import { useSWRConfig } from "swr";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Loading } from "@/components/loading";
import { ProblemNotice, ProblemPage } from "@/components/problem-notice";
import { StatusTag } from "@/components/proof/status-tag";
import { Button, buttonVariants, TextButton } from "@/components/ui/button";
import { api, ApiError, type Schema } from "@/lib/api/client";
import { firstName, packing, storeStatus, whatToDo } from "@/lib/copy/orders";
import { takeFocus } from "@/lib/focus";
import { clock, deadline, rupees } from "@/lib/format";
import { phoneShows, shopperToken, stateOf } from "@/lib/store";
import { useCommand } from "@/lib/use-command";
import { useNow } from "@/lib/use-now";
import { cn, pause } from "@/lib/utils";
import { BoardLink } from "./board-link";
import { EventLog } from "./event-log";
import { MessageActions } from "./message-actions";
import { MessageLetter } from "./message-letter";
import { PhonePane } from "./phone-pane";
import { StartStore } from "./start-store";
import { useMessage, useOrder, useStoreToken } from "./store-data";

type Order = Schema<"Order">;

const PLACE = "min-w-0 self-start xl:sticky xl:top-6 xl:col-start-2 xl:row-start-2";
const CARD = cn(PLACE, "@container flex flex-col gap-4 bg-paper p-4 sm:p-5 short:gap-3 short:sm:py-4 lg:min-h-(--pane)");

type OrderDetailProps = {
  id: string;
  /** What the list knows about it, shown until the rest is read. */
  row: Order | undefined;
  /** Where its problems lead back to. */
  listHref: string;
  Title: "h1" | "h2";
  titleRef: Ref<HTMLHeadingElement>;
  /** There is room for the shopper's side next to it. */
  hasPhone: boolean;
};

/** One order from both sides: what the store sees and does, and the phone of its shopper. */
export function OrderDetail({ id, row, listHref, ...props }: OrderDetailProps) {
  const { mutate } = useSWRConfig();
  const { order, error, reload, replace } = useOrder(id);
  const state = order && stateOf(order);

  const rereadList = useEffectEvent(() => {
    // First the order itself is seen to change, and then the list.
    if (row && stateOf(row) !== state) void pause(240).then(() => mutate("orders"));
  });
  useEffect(() => {
    if (state) rereadList();
  }, [state]);

  const known = order ?? row;
  if (known) {
    const events = order?.events;
    return <KnownOrder order={known} events={events} error={error} reload={reload} replace={replace} {...props} />;
  }
  if (!error) return <EmptyDetail />;
  return (
    <div className={PLACE}>
      <ProblemPage error={error} side="store">
        {error.type === "/problems/not-found" ? (
          <BoardLink href={listHref} className={buttonVariants()}>
            See all orders
          </BoardLink>
        ) : (
          <Button onClick={() => reload()}>Try again</Button>
        )}
      </ProblemPage>
    </div>
  );
}

export const EmptyDetail = ({ className }: { className?: string }) => (
  <div className={cn(CARD, className)}>
    <Loading label="Loading the order">
      <div className="grid gap-5">
        <div className="h-7 w-3/5 bg-photo" />
        <div className="h-20 w-4/5 bg-photo" />
        <div className="h-48 bg-photo" />
        <div className="h-13 w-2/5 bg-photo" />
      </div>
    </Loading>
  </div>
);

type KnownOrderProps = Pick<OrderDetailProps, "Title" | "titleRef" | "hasPhone"> & {
  order: Order;
  events: Schema<"OrderEvent">[] | undefined;
  error: ApiError | undefined;
  reload: (atLeastMs?: number) => Promise<void>;
  replace: (order: Schema<"OrderDetail">) => void;
};

function KnownOrder({ order, events, error, reload, replace, Title, titleRef, hasPhone }: KnownOrderProps) {
  const token = useStoreToken();
  const now = useNow(60_000);
  const { message, error: messageError, keep } = useMessage(order);
  const [isPreparedHere, setPreparedHere] = useState(false);
  const [isSettledHere, setSettledHere] = useState(false);
  const name = firstName(order.customer.name);
  const isHeld = order.status === "on_hold";
  const isWritten = order.message_sent_at !== null;
  const status = storeStatus(order);
  const instruction = whatToDo(order);
  const [toPack, note] = packing(order);

  /** A refusal may only mean that the shopper was faster. Then the order is read again. */
  async function attempt(command: () => Promise<void>) {
    try {
      await command();
    } catch (cause) {
      if (cause instanceof ApiError && cause.type === "/problems/order-already-resolved") {
        setSettledHere(true);
        await reload();
      }
      throw cause;
    }
  }

  const prepare = useCommand(() =>
    attempt(async () => {
      const written = await api.prepareMessage(token, order.id);
      const changed = await api.order(token, order.id);
      setPreparedHere(true);
      keep(written);
      replace(changed);
    }),
  );
  const decide = (action: Schema<"StoreDecision">["action"]) =>
    attempt(async () => {
      await api.decide(token, order.id, { action });
      setSettledHere(true);
      await reload();
    });

  const asShopper = !hasPhone && phoneShows(order, false) !== "nothing" && (
    <a
      href={`/o#${shopperToken(order.shopper_url)}`}
      target="_blank"
      className={buttonVariants({ variant: isHeld ? "primary" : "outline" })}
    >
      Open as the shopper
    </a>
  );

  return (
    <>
      <section aria-label={`Order ${order.number}`} className={CARD}>
        {error && (
          <ProblemNotice error={error} side="store" doing="reading">
            {error.type === "/problems/unauthorized" && <StartStore>Start a new one</StartStore>}
          </ProblemNotice>
        )}
        <header className="grid grid-cols-1 gap-1">
          <div className="flex items-center justify-between gap-4">
            <p className="min-w-0 text-small text-caption">
              Order {order.number}
              {order.shopper_tried_on && (
                <>
                  {" "}
                  · <span>{name} tried it on</span>
                </>
              )}
            </p>
            <div role="status" className="max-w-3/5 shrink-0">
              {/* The message comes first, and then what it changed. */}
              <StatusTag {...status} delay={status.look === "waiting" ? 160 : 0} />
            </div>
          </div>
          <Title ref={titleRef} tabIndex={-1} className="justify-self-start text-screen">
            {order.product.title} in {order.current_variant.color_name}
          </Title>
        </header>
        <Facts order={order} now={now} />

        {(isHeld || message) && <MessageLetter message={message} isWritten={isWritten} isFresh={isPreparedHere} />}
        <div className="grid min-h-25 content-start justify-items-start gap-2 @md:min-h-20">
          {!isHeld && (
            <>
              <p ref={isSettledHere ? takeFocus : undefined} tabIndex={-1} className="text-small text-caption">
                <b className="block text-lead text-ink">{toPack}</b> {note}
              </p>
              {asShopper}
            </>
          )}
          {isHeld && isWritten && <MessageActions message={message}>{asShopper}</MessageActions>}
          {isHeld && !isWritten && (
            <>
              <Button className="min-w-57" focusableWhenDisabled disabled={prepare.isClosed} onClick={() => prepare.run()}>
                {prepare.isRunning ? "Preparing…" : "Prepare the message"}
              </Button>
              <p className="text-small text-caption">You see the text before anything is sent.</p>
            </>
          )}
          {prepare.error && <ProblemNotice error={prepare.error} side="store" doing="sending" />}
          {messageError && <ProblemNotice error={messageError} side="store" doing="reading" />}
        </div>
        {events && <EventLog events={events} order={order} now={now} />}

        {isHeld && (
          <div className="mt-auto grid gap-1">
            {instruction && <p className="border-l-4 border-hold pl-3 text-small font-medium">{instruction}</p>}
            <div className="flex flex-wrap gap-x-6">
              <ConfirmDialog
                trigger={(asks) => <TextButton {...asks}>Release now</TextButton>}
                title="Send this parcel without an answer?"
                isHarmful={false}
                confirm="Release it"
                running="Releasing…"
                keep="Keep holding"
                side="store"
                onConfirm={() => decide("release")}
              >
                You can&apos;t undo this.
              </ConfirmDialog>
              <ConfirmDialog
                trigger={(asks) => (
                  <TextButton className="text-danger" {...asks}>
                    Cancel order
                  </TextButton>
                )}
                title={`Cancel order ${order.number}?`}
                confirm="Cancel order"
                running="Cancelling…"
                keep="Keep it"
                side="store"
                onConfirm={() => decide("cancel")}
              >
                You can&apos;t undo this.
              </ConfirmDialog>
            </div>
          </div>
        )}
      </section>
      {hasPhone && <PhonePane order={order} message={message} onChange={() => void reload(120)} />}
    </>
  );
}

type FactsProps = { order: Order; now: Date };

function Facts({ order, now }: FactsProps) {
  const { customer, payment_method, total_inr, status, hold_until, resolved_at } = order;
  const isCash = payment_method === "cod";
  return (
    <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-1 [&>dt]:text-caption">
      <dt>Customer</dt>
      <dd>
        {customer.name}, {customer.address_line}, {customer.city}
      </dd>
      <dt>{isCash ? "To collect" : "Paid"}</dt>
      <dd>
        <b>{rupees(total_inr)}</b> {isCash ? "cash on delivery" : "online"}
      </dd>
      {status === "on_hold" && hold_until && (
        <>
          <dt>Answer by</dt>
          <dd>{deadline(hold_until, now)}</dd>
        </>
      )}
      {resolved_at && (
        <>
          <dt>Settled</dt>
          <dd>{clock(resolved_at, now)}</dd>
        </>
      )}
    </dl>
  );
}
