"use client";

import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { useSWRConfig } from "swr";
import { DialogHome } from "@/components/confirm-dialog";
import { ShopperPage } from "@/components/shopper/shopper-page";
import { buttonVariants } from "@/components/ui/button";
import type { Schema } from "@/lib/api/client";
import { firstName } from "@/lib/copy/orders";
import { play } from "@/lib/motion/play";
import { useBefore } from "@/lib/motion/use-before";
import { phoneShows, shopperToken, stateOf } from "@/lib/store";

type PhonePaneProps = {
  order: Schema<"Order">;
  message: Schema<"Message"> | undefined;
  /** Something happened on the phone that the store should know about. */
  onChange: () => void;
};

/** The shopper's side of the same order: first the message, then the very page they would see on their own phone. */
export function PhonePane({ order, message, onChange }: PhonePaneProps) {
  const [isLinkOpened, setLinkOpened] = useState(false);
  const phone = useRef<HTMLElement>(null);
  const labelId = useId();
  const name = firstName(order.customer.name);
  const shows = phoneShows(order, isLinkOpened);
  const [showedBefore] = useBefore(shows, Object.is);
  useSameOrder(order);

  function openLink() {
    flushSync(() => setLinkOpened(true));
    phone.current?.focus();
  }

  return (
    <div className="grid grid-cols-1 content-start gap-y-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:grid-rows-subgrid xl:col-start-3">
      <p id={labelId} className="self-end text-small text-caption">
        <b className="text-ink">Shopper&apos;s phone.</b> In this demo you play {name} too.
      </p>
      <section
        ref={phone}
        aria-labelledby={labelId}
        tabIndex={-1}
        // The room that a real phone keeps free for its home bar goes to the picture.
        className="h-(--pane) border border-ink bg-ground [--screen:calc(var(--pane)+14px)] [contain:layout_paint] xl:sticky xl:top-6"
      >
        <div className="h-full overflow-y-auto overscroll-contain [scrollbar-width:thin]">
          {shows === "page" ? (
            <DialogHome value={phone}>
              <ShopperPage
                token={shopperToken(order.shopper_url)}
                cacheKey={order.id}
                placement="phone"
                isOpenedHere={isLinkOpened}
                onChange={onChange}
              />
            </DialogHome>
          ) : (
            <>
              <header className="flex h-12 items-center justify-between gap-4 border-b border-hairline bg-paper px-4">
                <p className="font-bold">Messages</p>
                <p className="text-small text-caption">{name}</p>
              </header>
              {shows === "nothing" && (
                <p className="px-4 py-5 text-small text-caption">
                  Nothing yet. {name} gets the link when you prepare the message.
                </p>
              )}
              {shows === "message" && message && (
                <Bubble message={message} isNew={showedBefore === "nothing"} onOpen={openLink} />
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}

/** When the store decided, or the shopper answered on another device, the page on the phone is read again. */
function useSameOrder(order: Schema<"Order">) {
  const { mutate } = useSWRConfig();
  const { id } = order;
  const state = stateOf(order);
  const shown: RefObject<string> = useRef(state);
  useEffect(() => {
    if (shown.current === state) return;
    shown.current = state;
    void mutate(["shopper", id]);
  }, [mutate, id, state]);
}

type BubbleProps = {
  message: Schema<"Message">;
  /** It comes in while somebody is looking, a moment after the store wrote it. */
  isNew: boolean;
  onOpen: () => void;
};

function Bubble({ message: { text, shopper_url }, isNew, onOpen }: BubbleProps) {
  const [before, after] = text.split(shopper_url);
  const bubble = useRef<HTMLDivElement>(null);

  const comeIn = useEffectEvent(() => {
    if (!isNew) return;
    const rise = [{ transform: "translateY(14px) scale(0.96)", opacity: 0 }, { transform: "none", opacity: 1 }];
    void play(bubble.current, rise, { duration: 450, delay: 380 });
  });
  useLayoutEffect(() => comeIn(), []);

  return (
    <div
      ref={bubble}
      data-slot="bubble"
      className="relative mx-4 my-5 max-w-[88%] origin-bottom-left bg-paper px-4 py-3.5"
    >
      {before}
      <button type="button" onClick={onOpen} className="my-1.5 grid w-full justify-items-start gap-2">
        <span aria-hidden className="max-w-full truncate font-bold underline underline-offset-4">
          {shopper_url}
        </span>
        <span className={buttonVariants({ size: "small" })}>Open the link</span>
      </button>
      {after}
      <span className="absolute top-full left-0 h-3 w-4 bg-paper [clip-path:polygon(0_0,100%_0,0_100%)]" />
    </div>
  );
}
