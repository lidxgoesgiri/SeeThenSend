"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { ProblemNotice } from "@/components/problem-notice";
import { storeKey } from "@/components/store/store-data";
import { Button, buttonVariants, TextButton } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { useCommand } from "@/lib/use-command";
import { cn } from "@/lib/utils";

type TryDemoProps = {
  /** In the bar there is only room for one short button, which always leads to the demo. */
  isCompact?: boolean;
  /** Another way to go, next to the button. */
  children?: ReactNode;
};

/** The way into the demo store. Whoever has one goes back to it, and may start a fresh one. */
export function TryDemo({ isCompact = false, children }: TryDemoProps) {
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
      <div className={cn(!isCompact && "flex flex-wrap items-center gap-x-5 gap-y-1 md:gap-y-3")}>
        {token !== null && !isFirst ? (
          <>
            <Link href="/store" className={cn(buttonVariants(look), isCompact && "lg:w-full")}>
              {isCompact ? "Try the demo" : "Back to your demo store"} {arrow}
            </Link>
            {!isCompact && (
              <TextButton focusableWhenDisabled disabled={isClosed} onClick={() => void start.run()}>
                {isOpening ? "Opening…" : "Start fresh"}
              </TextButton>
            )}
          </>
        ) : (
          <Button
            {...look}
            focusableWhenDisabled
            disabled={isClosed}
            onClick={openFirst}
            className={isCompact ? "w-32 max-[359px]:w-28 max-[359px]:px-2 lg:w-full" : "w-44"}
          >
            {isOpening ? "Opening…" : "Try the demo"} {!isOpening && arrow}
          </Button>
        )}
        {children}
      </div>
      {start.error && (
        <div className={cn(isCompact && "max-lg:absolute max-lg:inset-x-0 max-lg:top-full lg:mt-3")}>
          <ProblemNotice error={start.error} side="store" doing="sending" />
        </div>
      )}
    </div>
  );
}
