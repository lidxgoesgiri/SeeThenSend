import type { Metadata } from "next";
import { MotionToggle } from "@/components/motion/motion-toggle";
import { StoreGate } from "@/components/store/store-gate";
import { TopBar } from "@/components/store/top-bar";

export const metadata: Metadata = { robots: { index: false } };

export default function StoreLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <TopBar />
      <main id="main">
        <StoreGate>{children}</StoreGate>
      </main>
      <footer className="px-4 pb-6 md:hidden">
        <MotionToggle />
      </footer>
    </>
  );
}
