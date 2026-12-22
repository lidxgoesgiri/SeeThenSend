"use client";

import { ProblemNotice } from "@/components/problem-notice";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { focusMain } from "@/lib/focus";
import { storeKey } from "@/lib/session";
import { orderIn } from "@/lib/store";
import { useCommand } from "@/lib/use-command";

type StartStoreProps = { children: string };

/** One press gives this device a demo store of its own. What stands behind the gate then opens by itself. */
export function StartStore({ children }: StartStoreProps) {
  const start = useCommand(async () => {
    const { workspace_token } = await api.createWorkspace();
    // An order of the store before this one is not in the new one.
    if (orderIn(location.pathname)) history.replaceState(null, "", "/store");
    storeKey.set(workspace_token);
    focusMain();
  });
  return (
    <>
      <Button className="w-44 max-w-full" focusableWhenDisabled disabled={start.isClosed} onClick={() => start.run()}>
        {start.isRunning ? "Opening…" : children}
      </Button>
      {start.error && <ProblemNotice error={start.error} side="store" doing="sending" />}
    </>
  );
}
