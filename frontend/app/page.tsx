import { MotionToggle } from "@/components/motion/motion-toggle";

export default function Home() {
  return (
    <main id="main" className="grid min-h-svh content-center justify-items-start gap-6 px-(--page)">
      <h1 className="max-w-[14ch] text-display">See it on you, then we send it.</h1>
      <p className="max-w-[34ch] text-lead">
        Cash-on-delivery parcels wait until the shopper has seen the garment on and answered.
      </p>
      <MotionToggle />
    </main>
  );
}
