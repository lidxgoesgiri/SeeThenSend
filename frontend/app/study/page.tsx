import type { Metadata } from "next";
import { Study } from "@/components/study/study";

/** People see this in the preview of the link before they take part, so it must not tell what is compared. */
export const metadata: Metadata = {
  title: "Six pretend orders",
  description: "A short study. Nothing is bought or sent.",
  robots: { index: false },
};

export default function StudyPage() {
  return (
    <main id="main" className="mx-auto max-w-120">
      <header className="flex h-12 items-center border-b border-hairline bg-paper px-4">
        <p className="font-bold">
          SeeThenSend <span className="text-small font-normal text-caption">study</span>
        </p>
      </header>
      <Study />
    </main>
  );
}
