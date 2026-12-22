"use client";

import { SWRConfig } from "swr";
import { useHash } from "@/lib/use-hash";
import { EmptyOrder, ShopperPage } from "./shopper-page";

const freshCache = { provider: () => new Map() };

/** The order whose key stands behind the `#`. Another key gets a cache of its own, so no order shows up in another. */
export function ShopperLink() {
  const token = useHash();
  if (token === null) return <EmptyOrder />;
  return (
    <SWRConfig key={token} value={freshCache}>
      <ShopperPage token={token} cacheKey="link" placement="page" />
    </SWRConfig>
  );
}
