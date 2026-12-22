"use client";

import { ProblemNotice } from "@/components/problem-notice";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { focusMain } from "@/lib/focus";
import { useCommand } from "@/lib/use-command";
import { storeKey } from "./store-data";

type StartStoreProps = { children: string };

/** One press gives this device a demo store of its own. The board then opens by itself. */
export function StartStore({ children }: StartStoreProps) {
  const start = useCommand(async () => {
    const { workspace_token } = await api.createWorkspace();
    // An order of the store before this one is not in the new one.
    history.replaceState(null, "", "/store");
    storeKey.set(workspace_token);
    focusMain();
  });
  return (
    <>
      <Button className="min-w-44" focusableWhenDisabled disabled={start.isClosed} onClick={() => start.run()}>
        {start.isRunning ? "Opening…" : children}
      </Button>
      {start.error && <ProblemNotice error={start.error} side="store" doing="sending" />}
    </>
  );
}
