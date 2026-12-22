import Link from "next/link";
import { Brand } from "@/components/brand";
import { MotionToggle } from "@/components/motion/motion-toggle";

type SiteFooterProps = { asksForVolunteers: boolean };

export const SiteFooter = ({ asksForVolunteers }: SiteFooterProps) => (
  <footer className="on-ink grid gap-6 bg-ink px-(--side) pt-14 pb-10 text-paper">
    <Brand />
    {asksForVolunteers && (
      <Link href="/study" className="inline-flex min-h-11 items-center justify-self-start no-underline">
        <span className="draws-line">Volunteer study</span>
      </Link>
    )}
    <span data-enter="" className="crease h-px bg-on-dark" />
    <p className="max-w-[60ch] text-small text-on-dark">
      Loom &amp; Lane is a demo store. Orders and customers are made up. Try-ons by the Clothsy AI API. Layout and motion
      parts from 8B templates (MIT).
    </p>
    <MotionToggle className="justify-self-start" />
  </footer>
);
