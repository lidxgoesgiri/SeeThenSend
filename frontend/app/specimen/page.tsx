import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Specimen } from "./specimen";

export const metadata: Metadata = { title: "Specimen", robots: { index: false } };

/** Every token and every piece on one sheet. Built only with sample data, never for visitors. */
export default function SpecimenPage() {
  if (process.env.NEXT_PUBLIC_API_MODE !== "fixtures") notFound();
  return <Specimen />;
}
