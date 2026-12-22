import { Plus } from "lucide-react";
import type { CSSProperties } from "react";

const QUESTIONS = [
  {
    question: "Does the shopper need to upload a photo?",
    answer: "No. They can see the garment on a model and answer.",
  },
  {
    question: "Is the picture exactly what arrives?",
    answer: "No. It is an AI-generated try-on, and the real fit may differ.",
  },
  {
    question: "What if nobody answers?",
    answer: "The store decides: keep holding, send it or cancel it.",
  },
  {
    question: "Who can see my photo?",
    answer:
      "The photo goes only to Clothsy AI, which makes the preview and keeps its copy for up to 35 days. Anyone with your order link, including the store, can see the preview. We delete both 24 hours after you answer, or after 7 days at the latest.",
  },
  { question: "Is Loom & Lane a real shop?", answer: "No. It is a demo store with made-up orders." },
];

/** One after the other, but ever closer together. */
const AFTER_MS = [0, 45, 80, 110, 135];

export const Questions = () => (
  <section id="faq" className="px-(--side) py-(--section)">
    <h2 data-enter="" className="text-section">
      Questions
    </h2>
    <div className="mt-7 md:mt-12">
      {QUESTIONS.map(({ question, answer }, i) => (
        <details
          key={question}
          data-enter=""
          className="group border-t border-ink"
          style={{ "--after": `${AFTER_MS[i]}ms` } as CSSProperties}
        >
          <summary className="flex min-h-17 cursor-pointer list-none items-center justify-between gap-5 py-4 [&::-webkit-details-marker]:hidden">
            <h3 className="text-lead font-bold tracking-[-0.01em]">{question}</h3>
            <Plus aria-hidden className="size-6 shrink-0 transition-[rotate] duration-400 ease-out group-open:rotate-45" />
          </summary>
          <p className="max-w-[60ch] pr-11 pb-6">{answer}</p>
        </details>
      ))}
    </div>
  </section>
);
