"use client";

import { useEffect, useEffectEvent } from "react";
import { api, type Schema } from "@/lib/api/client";
import { retryDelay } from "@/lib/api/retry";
import { pause } from "@/lib/utils";

type TryOnWatchProps = {
  token: string;
  id: string;
  /** What the answer to the order for it asked for. Zero when the page was opened later. */
  firstWait: number;
  onAnswer: (tryOn: Schema<"TryOn">) => void;
  /** It cannot be found any more, or the service stays away. */
  onLost: () => void;
};

/** Asks how one try-on is doing until it is over, never sooner than the last answer allows. Draws nothing. */
export function TryOnWatch({ token, id, firstWait, onAnswer, onLost }: TryOnWatchProps) {
  const waitAtFirst = useEffectEvent(() => firstWait);
  const pass = useEffectEvent(onAnswer);
  const giveUp = useEffectEvent(onLost);

  useEffect(() => {
    let isHere = true;
    async function watch() {
      let wait: number | null = waitAtFirst();
      let failures = 0;
      while (wait !== null) {
        await pause(wait);
        if (!isHere) return;
        try {
          const tryOn = await api.tryOn(token, id);
          if (!isHere) return;
          failures = 0;
          wait = tryOn.poll_after_ms;
          pass(tryOn);
        } catch (error) {
          failures += 1;
          wait = retryDelay(error, failures);
          if (wait === null && isHere) giveUp();
        }
      }
    }
    void watch();
    return () => {
      isHere = false;
    };
  }, [token, id]);

  return null;
}
