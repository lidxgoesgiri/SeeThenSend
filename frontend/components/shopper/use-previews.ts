import { useState } from "react";
import type { Schema } from "@/lib/api/client";
import { motionIsOn } from "@/lib/motion/play";
import type { Arrival } from "@/lib/preview";

type TryOn = Schema<"TryOn">;

/** `since`: when it was ordered, by the clock of this device. */
type Making = { since: number; wait: number; answers: number };

const without = (arrivals: Arrival[], variantId: string) => arrivals.filter((arrival) => arrival.variantId !== variantId);

/** What this page has heard about try-ons since it was opened. A page that opens later knows only the order. */
export function usePreviews(refresh: () => Promise<void>) {
  const [making, setMaking] = useState<Record<string, Making>>({});
  const [arrivals, setArrivals] = useState<Arrival[]>([]);

  /** Every answer about a try-on ends up here, also the one to the order for it. */
  async function hear({ id, variant_id, status, verdict, elapsed_ms, poll_after_ms }: TryOn) {
    const isNew = making[id] === undefined;
    if (poll_after_ms !== null) {
      const since = Date.now() - elapsed_ms;
      setMaking((all) => ({
        ...all,
        // The way back takes a moment, and not always the same. The seconds must never run backwards.
        [id]: { since: Math.min(since, all[id]?.since ?? since), wait: poll_after_ms, answers: (all[id]?.answers ?? 0) + 1 },
      }));
      if (!isNew) return;
    } else if (status !== "deleted") {
      const isReady = status === "ready" && verdict !== "shifted" && verdict !== "shortened";
      const arrival = { variantId: variant_id, isReady, isWrapped: isReady && motionIsOn() };
      setArrivals((all) => [...without(all, variant_id), arrival]);
    }
    await refresh();
  }

  return {
    making,
    arrivals,
    hear,
    /** It was looked at, or it is gone. */
    forget: (variantId: string) => setArrivals((all) => without(all, variantId)),
    unwrap: (variantId: string) =>
      setArrivals((all) => all.map((arrival) => (arrival.variantId === variantId ? { ...arrival, isWrapped: false } : arrival))),
  };
}
