"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { ProblemNotice } from "@/components/problem-notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { storeKey } from "@/lib/session";
import { useCommand } from "@/lib/use-command";
import { cn } from "@/lib/utils";

type TryDemoProps = {
  /** In the bar there is only room for one short button, which always leads to the demo. */
  isCompact?: boolean;
};

/** On a phone it shares the bar with the menu, so there it is no wider than its words. */
const IN_BAR = "w-27 px-2 sm:w-32";

/** The way into the demo store. Whoever has one goes back to it, and may start a fresh one. */
export function TryDemo({ isCompact = false }: TryDemoProps) {
  const router = useRouter();
  const token = useSyncExternalStore(storeKey.subscribe, storeKey.get, () => null);
  const [isFirst, setFirst] = useState(false);
  const [isLeaving, startLeaving] = useTransition();
  const start = useCommand(async () => {
    router.prefetch("/store");
    const { workspace_token } = await api.createWorkspace();
    startLeaving(() => router.push("/store"));
    storeKey.set(workspace_token);
  });
  const isOpening = start.isRunning || isLeaving;
  const isClosed = start.isClosed || isLeaving;
  const look = isCompact ? ({ size: "small" } as const) : {};
  const arrow = !isCompact && <ArrowRight aria-hidden />;

  function openFirst() {
    // The key arrives a moment before the page changes. Until then this stays the button that was pressed.
    setFirst(true);
    void start.run();
  }

  return (
    <div className={cn(!isCompact && "grid justify-items-start gap-3")}>
      {/* Where two buttons do not fit next to each other, both are as wide as the place they stand in. */}
      <div className={cn(!isCompact && "flex flex-wrap gap-3 *:grow max-[359px]:*:px-3")}>
        {token !== null && !isFirst ? (
          <>
            <Link href="/store" className={cn(buttonVariants(look), isCompact && IN_BAR)}>
              {isCompact ? "Try the demo" : "Back to your demo store"} {arrow}
            </Link>
            {!isCompact && (
              <Button focusableWhenDisabled disabled={isClosed} onClick={() => void start.run()} className="w-44">
                {isOpening ? "Opening…" : "Start fresh"} {!isOpening && arrow}
              </Button>
            )}
          </>
        ) : (
          <Button
            {...look}
            focusableWhenDisabled
            disabled={isClosed}
            onClick={openFirst}
            className={isCompact ? IN_BAR : "w-44"}
          >
            {isOpening ? "Opening…" : "Try the demo"} {!isOpening && arrow}
          </Button>
        )}
      </div>
      {start.error && (
        <div className={cn(isCompact && "absolute inset-x-0 top-full")}>
          <ProblemNotice error={start.error} side="store" doing="sending" />
        </div>
      )}
    </div>
  );
}
