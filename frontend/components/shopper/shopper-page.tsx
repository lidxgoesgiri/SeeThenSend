"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { Loading } from "@/components/loading";
import { MotionToggle } from "@/components/motion/motion-toggle";
import { ProblemNotice, ProblemPage } from "@/components/problem-notice";
import { GarmentWipe } from "@/components/proof/garment-wipe";
import { HoldTape } from "@/components/proof/hold-tape";
import { ProofFrame } from "@/components/proof/proof-frame";
import { Button } from "@/components/ui/button";
import { api, ApiError, type Schema } from "@/lib/api/client";
import { PHOTO_FACTS } from "@/lib/copy/photo";
import { pictureCaption } from "@/lib/copy/tryon";
import { takeFocus } from "@/lib/focus";
import { rupees } from "@/lib/format";
import { optionOf, receipt, tape } from "@/lib/shopper";
import { useNow } from "@/lib/use-now";
import { AnswerBar } from "./answer-bar";
import { ColourChoice } from "./colour-choice";
import { DeletePhoto } from "./delete-photo";
import { Receipt } from "./receipt";
import { useShopperOrder } from "./shopper-data";

/** The picture takes what the tape, the colours and the answer leave of the screen, or of the phone in the store. */
const PICTURE = "h-[clamp(200px,calc(var(--screen)-450px),520px)]";

type ShopperPageProps = {
  token: string;
  /** What this order is called in the cache. */
  cacheKey: string;
  /** On its own, or inside the phone on the store's screen. The parent sets the height it has as `--screen`. */
  placement: "page" | "phone";
  /** The store may want to look at the order again. */
  onChange?: () => void;
};

export function ShopperPage({ token, cacheKey, placement, onChange }: ShopperPageProps) {
  const { order, error, reload, replace } = useShopperOrder(token, cacheKey);
  const isRead = order !== undefined;

  const tellStore = useEffectEvent(async () => {
    try {
      await api.opened(token);
      onChange?.();
    } catch {
      // Nothing the shopper could do about it, and nothing they would miss.
    }
  });
  useEffect(() => {
    if (isRead) void tellStore();
  }, [isRead]);

  if (order) {
    const props = { order, error, token, placement, reload, replace, onChange: () => onChange?.() };
    return <ReadOrder {...props} />;
  }
  if (!error) return <EmptyOrder />;
  return (
    <ProblemPage error={error} side="shopper">
      {error.type !== "/problems/not-found" && <Button onClick={reload}>Try again</Button>}
    </ProblemPage>
  );
}

export const EmptyOrder = () => (
  <Loading label="Loading your order">
    <div className="h-12 border-b border-hairline bg-paper" />
    <div className="h-9 bg-hairline" />
    <div className={`bg-photo ${PICTURE}`} />
    <div className="grid gap-3 px-4 pt-3">
      <div className="h-10 w-3/5 bg-photo" />
      <div className="h-7 w-4/5 bg-photo" />
      <div className="h-12 bg-photo" />
    </div>
  </Loading>
);

type ReadOrderProps = {
  order: Schema<"ShopperOrder">;
  error: ApiError | undefined;
  token: string;
  placement: "page" | "phone";
  reload: () => Promise<void>;
  replace: (order: Schema<"ShopperOrder">) => Promise<void>;
  onChange: () => void;
};

function ReadOrder({ order, error, token, placement, reload, replace, onChange }: ReadOrderProps) {
  const now = useNow(60_000);
  const [chosenId, choose] = useState(order.current_variant_id);
  const [isAnsweredHere, setAnsweredHere] = useState(false);
  const [isTooLate, setTooLate] = useState(false);

  // The other colours are fetched before anybody asks for them, so that a change shows at once.
  useEffect(() => {
    for (const { picture } of order.options) if (picture.recorded_at) new Image().src = picture.image.url;
  }, [order.options]);

  const isOpen = order.can_answer;
  const option = optionOf(order, isOpen ? chosenId : order.current_variant_id);
  if (!option) return null;

  const [Title, Section] = placement === "page" ? (["h1", "h2"] as const) : (["h2", "h3"] as const);
  const garment = `${order.product.title} in ${option.color_name}`;
  const atTheDoor = order.payment_method === "cod" ? `${rupees(order.total_inr)} at the door` : "already paid";
  const outcome = receipt(order);

  async function answer(given: Schema<"Answer">) {
    try {
      const changed = await api.answer(token, given);
      if (given.answer !== "address_wrong") setAnsweredHere(true);
      await replace(changed);
    } catch (cause) {
      const type = cause instanceof ApiError && cause.type;
      if (type === "/problems/variant-unavailable") await reload();
      if (type !== "/problems/order-already-resolved") throw cause;
      setAnsweredHere(true);
      setTooLate(true);
      await reload();
    }
    onChange();
  }

  async function deletePhoto() {
    await api.deletePhoto(token);
    await reload();
    onChange();
  }

  return (
    <>
      <header className="flex h-12 items-center justify-between gap-4 border-b border-hairline bg-paper px-4">
        <p className="font-bold">
          {order.store_name} <span className="text-small font-normal text-caption">demo store</span>
        </p>
        <p className="text-small text-caption">Order {order.number}</p>
      </header>
      {error && <ProblemNotice error={error} side="shopper" doing="reading" />}
      <HoldTape {...tape(order, now)} />
      <ProofFrame edge={isOpen ? "waiting" : "settled"} className={PICTURE}>
        <GarmentWipe image={option.picture.image} onStale={reload} />
      </ProofFrame>

      <div className="grid grid-cols-1 gap-3 px-4 pt-3 pb-3.5">
        <p className="text-small text-caption">{pictureCaption(option.picture)}</p>
        {isOpen ? (
          <>
            <div>
              <Title className="text-screen">{order.first_name}, shall we send it?</Title>
              <p>
                {garment} · {atTheDoor}
              </p>
            </div>
            {order.options.length > 1 && (
              <ColourChoice
                options={order.options}
                orderedId={order.ordered_variant_id}
                chosenId={option.variant_id}
                onChoose={choose}
              />
            )}
          </>
        ) : (
          <div>
            <Title tabIndex={-1} ref={isAnsweredHere ? takeFocus : undefined} className="text-screen">
              {outcome.title}
            </Title>
            <p>{garment}</p>
          </div>
        )}
      </div>

      {isOpen ? (
        <AnswerBar order={order} option={option} onAnswer={answer} />
      ) : (
        <Receipt stamp={outcome.stamp} text={outcome.text} isFresh={isAnsweredHere}>
          {isTooLate && <p>This order is already settled.</p>}
          <DeletePhoto photo={order.photo} onDelete={deletePhoto}>
            Delete my photo now
          </DeletePhoto>
        </Receipt>
      )}

      <div className="grid grid-cols-1 gap-6 px-4 py-8">
        <section className="grid gap-1">
          <Section className="font-bold">Delivery address</Section>
          <p>
            {order.address.line}, {order.address.city}
          </p>
        </section>
        {isOpen && (
          <section className="grid gap-2">
            <Section className="font-bold">What happens to your photo</Section>
            <p>{PHOTO_FACTS}</p>
            <DeletePhoto photo={order.photo} onDelete={deletePhoto}>
              Delete my photo
            </DeletePhoto>
          </section>
        )}
        {placement === "page" && <MotionToggle className="justify-self-start" />}
      </div>
    </>
  );
}
