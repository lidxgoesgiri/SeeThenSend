import type { Metadata, Viewport } from "next";
import { ShopperLink } from "@/components/shopper/shopper-link";

export const metadata: Metadata = {
  title: "Your order",
  description: "See what you ordered and tell the store whether to send it.",
  robots: { index: false },
};

/** The answer reaches down to the edge of the phone and keeps clear of its home bar by itself. */
export const viewport: Viewport = { viewportFit: "cover" };

export default function ShopperRoute() {
  return (
    <main id="main" className="mx-auto max-w-120 overflow-x-clip [--screen:100svh]">
      <ShopperLink />
    </main>
  );
}
