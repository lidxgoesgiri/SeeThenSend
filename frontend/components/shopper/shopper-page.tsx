"use client";

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import useSWR from "swr";
import { Brand } from "@/components/brand";
import { Loading } from "@/components/loading";
import { ProblemNotice, ProblemPage } from "@/components/problem-notice";
import { GarmentWipe } from "@/components/proof/garment-wipe";
import { HoldTape } from "@/components/proof/hold-tape";
import { ParcelFlaps } from "@/components/proof/parcel-flaps";
import { PhotoPlusGarment } from "@/components/proof/photo-plus-garment";
import { Picture } from "@/components/proof/picture";
import { ProofFrame } from "@/components/proof/proof-frame";
import { Button } from "@/components/ui/button";
import { api, ApiError, type Schema } from "@/lib/api/client";
import { pictureCaption } from "@/lib/copy/tryon";
import { takeFocus } from "@/lib/focus";
import { rupees } from "@/lib/format";
import { otherColourLine, pictureOf, previewLine, type Showing } from "@/lib/preview";
import { storeKey } from "@/lib/session";
import { isRunning, optionOf, previewOf, receipt, tape } from "@/lib/shopper";
import { useCommand } from "@/lib/use-command";
import { useNow } from "@/lib/use-now";
import { AnswerBar } from "./answer-bar";
import { ColourChoice } from "./colour-choice";
import { DeletePhoto } from "./delete-photo";
import { OrderFacts } from "./order-facts";
import { PhotoStep } from "./photo-step";
import { PreviewLine, type PreviewSlot } from "./preview-line";
import { Receipt } from "./receipt";
import { useShopperOrder } from "./shopper-data";
import { TryOnWatch } from "./try-on-watch";
import { usePreviews } from "./use-previews";

type ShopperOrder = Schema<"ShopperOrder">;

/** The picture takes what the tape, the colours and the answer leave of the screen, or of the phone in the store. */
const PICTURE = "h-[clamp(130px,calc(var(--screen)-440px),520px)]";
/** Smaller while a photo is added, so that the fields are in sight. */
const SMALL_PICTURE = "h-[clamp(160px,calc(var(--screen)*0.3),280px)]";

/* Both links lead away from here, so they are plain ones: a phone need not load what a link of Next.js brings along. */
/* eslint-disable @next/next/no-html-link-for-pages */

type ShopperPageProps = {
  token: string;
  /** What this order is called in the cache. */
  cacheKey: string;
  /** On its own, or inside the phone on the store's screen. The parent sets the height it has as `--screen`. */
  placement: "page" | "phone";
  /** The link was tapped on this very screen, so the change to this page may be seen. */
  isOpenedHere?: boolean;
  /** The store may want to look at the order again. */
  onChange?: () => void;
};

export function ShopperPage({ token, cacheKey, placement, isOpenedHere = false, onChange }: ShopperPageProps) {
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
    const props = { order, error, token, placement, isOpenedHere, reload, replace, onChange: () => onChange?.() };
    return <ReadOrder {...props} />;
  }
  if (!error) return <EmptyOrder />;
  return (
    <>
      {placement === "page" && (
        <a href="/" className="mx-4 mt-6 inline-flex min-h-11 items-center no-underline">
          <Brand />
        </a>
      )}
      <ProblemPage error={error} side="shopper">
        {error.type !== "/problems/not-found" && <Button onClick={reload}>Try again</Button>}
      </ProblemPage>
    </>
  );
}

/** Back to the other side for whoever plays both on one device. A real shopper has no key to a store. */
function ToStore() {
  const hasStore = useSyncExternalStore(storeKey.subscribe, () => storeKey.get() !== null, () => false);
  return (
    hasStore && (
      <a href="/store" className="inline-flex min-h-11 items-center font-medium underline-offset-4">
        See what the store sees
      </a>
    )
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

/** These say that the page is older than the order. */
const OUTDATED: ReadonlySet<ApiError["type"]> = new Set([
  "/problems/order-already-resolved",
  "/problems/variant-unavailable",
  "/problems/live-tryon-unavailable",
  "/problems/consent-required",
  "/problems/access-code-invalid",
  "/problems/photo-missing",
]);

/** Nothing is left to try. The order says so itself once it is read again. A service that is away may soon be back. */
const isUsedUp = (cause: unknown) =>
  cause instanceof ApiError &&
  cause.type === "/problems/live-tryon-unavailable" &&
  cause.problem?.reason !== "engine_down";

type ReadOrderProps = {
  order: ShopperOrder;
  error: ApiError | undefined;
  token: string;
  placement: "page" | "phone";
  isOpenedHere: boolean;
  reload: () => Promise<void>;
  replace: (order: ShopperOrder) => Promise<void>;
  onChange: () => void;
};

function ReadOrder({ order, error, token, placement, isOpenedHere, reload, replace, onChange }: ReadOrderProps) {
  const now = useNow(60_000);
  const [chosenId, setChosenId] = useState(order.current_variant_id);
  const [showing, setShowing] = useState<Showing>("best");
  const [isAnsweredHere, setAnsweredHere] = useState(false);
  const [isTooLate, setTooLate] = useState(false);
  const [isAddingPhoto, setAddingPhoto] = useState(false);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const { making, arrivals, hear, forget, unwrap } = usePreviews(refresh);

  // The other colours are fetched before anybody asks for them, so that a change shows at once.
  useEffect(() => {
    for (const { picture } of order.options) if (picture.recorded_at) new Image().src = picture.image.url;
  }, [order.options]);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);

  const isOpen = order.can_answer;
  const option = optionOf(order, isOpen ? chosenId : order.current_variant_id);
  const preview = option ? previewOf(order, option) : "none";
  const tryOnId = option?.tryon?.id;
  const { data: ended, mutate: rereadEnded } = useSWR(
    tryOnId && (preview === "failed" || preview === "set-aside" || preview === "change-photo") ? ["tryon", tryOnId] : null,
    ([, id]) => api.tryOn(token, id),
  );
  const { data: catalog } = useSWR(preview === "making" ? "catalog" : null, api.catalog);
  const start = useCommand(async (variantId: string) => {
    await begin(() => api.startTryOn(token, { variant_id: variantId }));
    focusOn("news");
  });
  if (!option) return null;

  const [Title, Section] = placement === "page" ? (["h1", "h2"] as const) : (["h2", "h3"] as const);
  const garment = `${order.product.title} in ${option.color_name}`;
  const atTheDoor = order.payment_method === "cod" ? `${rupees(order.total_inr)} at the door` : "already paid";
  const outcome = receipt(order);
  const hasStep = isAddingPhoto && isOpen;
  const isMaking = preview === "making";
  const wait = tryOnId ? making[tryOnId] : undefined;
  const cloth = catalog?.products.flatMap(({ variants }) => variants).find(({ id }) => id === option.variant_id)?.garment;
  const best = pictureOf(option, showing, ended?.image ?? null);
  const shown = isMaking && cloth ? { kind: "garment" as const, image: cloth, note: null, recorded_at: null } : best;
  const isWrapped = arrivals.some((arrival) => arrival.isWrapped && arrival.variantId === option.variant_id);
  const isPhotoShown = hasStep && photo !== null;

  async function refresh() {
    await reload();
    onChange();
  }

  function focusOn(slot: PreviewSlot) {
    line.current?.querySelector<HTMLElement>(`[data-slot=${slot}]`)?.focus();
  }

  /** A refusal may only mean that the page is older than the order. Then the order is read again. */
  async function attempt(command: () => Promise<void>) {
    try {
      await command();
    } catch (cause) {
      if (cause instanceof ApiError && OUTDATED.has(cause.type)) {
        if (cause.type === "/problems/order-already-resolved") {
          setAnsweredHere(true);
          setTooLate(true);
        }
        await refresh();
      }
      throw cause;
    }
  }

  async function answer(given: Schema<"Answer">) {
    const changed = await api.answer(token, given);
    if (given.answer !== "address_wrong") setAnsweredHere(true);
    await replace(changed);
    onChange();
  }

  function choose(variantId: string) {
    if (option) forget(option.variant_id);
    setChosenId(variantId);
  }

  function leaveStep(next: PreviewSlot) {
    flushSync(() => setAddingPhoto(false));
    focusOn(next);
    // The step is longer than what it gives way to, and what happens next happens in the picture.
    frame.current?.scrollIntoView({ block: "nearest" });
  }

  async function begin(send: () => Promise<Schema<"TryOn">>) {
    try {
      await attempt(async () => {
        const tryOn = await send();
        setShowing("best");
        await hear(tryOn);
      });
    } catch (cause) {
      if (!isUsedUp(cause)) throw cause;
    }
  }

  async function sendPhoto(accessCode: string) {
    if (!photo || !option) return;
    const chosen = { file: photo.blob, consentVersion: order.consent.version, variantId: option.variant_id };
    await begin(async () => (await api.addPhoto(token, { ...chosen, ...(accessCode && { accessCode }) })).tryon);
    leaveStep("news");
  }

  async function deletePhoto() {
    await api.deletePhoto(token);
    setPhoto(null);
    for (const { variantId } of arrivals) forget(variantId);
    await refresh();
  }

  function stage() {
    if (!option) return null;
    if (isPhotoShown) return <Picture image={{ url: photo.url, alt: "Your photo" }} />;
    if (isMaking) {
      const photoUrl = photo?.url ?? null;
      const answers = wait?.answers ?? 0;
      return (
        <PhotoPlusGarment
          key={tryOnId}
          photoUrl={photoUrl}
          garment={cloth}
          colour={option.color_name}
          isFresh={photoUrl !== null && answers === 1}
          answers={answers}
        />
      );
    }
    return <GarmentWipe picture={best} onStale={best === option.picture ? reload : rereadEnded} />;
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
      <HoldTape {...tape(order, now)} isNew={isOpenedHere} />
      <ProofFrame ref={frame} edge={isOpen ? "waiting" : "settled"} className={hasStep ? SMALL_PICTURE : PICTURE}>
        {stage()}
        {isWrapped && !hasStep && best.kind === "on_you" && (
          <ParcelFlaps onOpened={() => unwrap(option.variant_id)} />
        )}
      </ProofFrame>

      {hasStep ? (
        <>
          <p role="status" className="px-4 py-3 text-small leading-snug text-caption">
            {isPhotoShown ? "Your photo. It isn't sent yet." : pictureCaption(shown)}
          </p>
          <PhotoStep
            Title={Title}
            order={order}
            colour={option.color_name}
            hasPhoto={photo !== null}
            onPhoto={(blob) => setPhoto({ blob, url: URL.createObjectURL(blob) })}
            onSend={sendPhoto}
            onLeave={() => leaveStep("preview-button")}
            onSample={
              option.sample && option.picture.kind !== "on_you"
                ? () => {
                    setShowing("sample");
                    leaveStep("preview-link");
                  }
                : null
            }
          />
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 px-4 pt-2 pb-2.5">
            <PreviewLine
              ref={line}
              caption={pictureCaption(shown)}
              line={previewLine({ order, option, showing, ended: ended ?? null, arrivals })}
              other={isOpen ? otherColourLine(order, option, arrivals) : null}
              madeSince={isMaking ? (wait?.since ?? null) : null}
              error={start.error}
              isStarting={start.isRunning}
              isClosed={start.isClosed}
              onButton={(does) => (does === "start" ? void start.run(option.variant_id) : setAddingPhoto(true))}
              onShow={setShowing}
              onSeeOther={(variantId) => {
                choose(variantId);
                focusOn("news");
              }}
            />
            {isOpen ? (
              <>
                <div>
                  <Title className="text-screen">{order.first_name}, shall we send it?</Title>
                  <p>
                    {garment}
                    <br />
                    {atTheDoor}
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
            <AnswerBar order={order} option={option} onAnswer={(given) => attempt(() => answer(given))} />
          ) : (
            <Receipt stamp={outcome.stamp} text={outcome.text} isFresh={isAnsweredHere}>
              {isTooLate && <p>This order is already settled.</p>}
              <DeletePhoto photo={order.photo} onDelete={deletePhoto}>
                Delete my photo now
              </DeletePhoto>
              {placement === "page" && <ToStore />}
            </Receipt>
          )}
          <OrderFacts Title={Section} order={order} hasMotionToggle={placement === "page"} onDeletePhoto={deletePhoto} />
        </>
      )}

      {isOpen &&
        order.options.map(
          ({ tryon }) =>
            tryon &&
            isRunning(tryon) && (
              <TryOnWatch
                key={tryon.id}
                token={token}
                id={tryon.id}
                firstWait={making[tryon.id]?.wait ?? 0}
                onAnswer={hear}
                onLost={refresh}
              />
            ),
        )}
    </>
  );
}
