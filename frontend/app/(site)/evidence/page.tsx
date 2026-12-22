import type { Metadata } from "next";
import { Evidence } from "@/components/evidence/evidence";
import { SitePage } from "@/components/site-page";

export const metadata: Metadata = {
  title: "Measurements",
  description:
    "How long a try-on takes, whether it keeps the garment's colour, and what failed. Every number says what it comes from.",
  alternates: { canonical: "/evidence" },
};

const SECTIONS = [
  { id: "speed", name: "Speed" },
  { id: "colour", name: "Colour" },
  { id: "failed", name: "What failed" },
  { id: "study", name: "The study" },
];

export default function EvidencePage() {
  return (
    <SitePage sections={SECTIONS} asksForVolunteers={false}>
      <Evidence />
    </SitePage>
  );
}
