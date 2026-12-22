"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { SWRConfig } from "swr";
import { storeKey } from "@/lib/session";
import { StartStore } from "./start-store";
import { StoreToken } from "./store-data";

const freshCache = { provider: () => new Map() };

type StoreGateProps = { children: ReactNode };

/** Everything behind it belongs to the demo store of this device. Another store gets a cache of its own. */
export function StoreGate({ children }: StoreGateProps) {
  const token = useSyncExternalStore(storeKey.subscribe, storeKey.get, () => "");
  if (token === null) {
    return (
      <div className="mx-auto grid max-w-400 justify-items-start gap-5 px-4 py-16 lg:px-6">
        <h1 className="max-w-[16ch] text-section">Open a demo store and answer as the shopper.</h1>
        <p className="text-lead">Six example orders are waiting. Nothing is sent to anyone.</p>
        <StartStore>Try the demo</StartStore>
      </div>
    );
  }
  return (
    <StoreToken value={token}>
      <SWRConfig key={token} value={freshCache}>
        {children}
      </SWRConfig>
    </StoreToken>
  );
}
