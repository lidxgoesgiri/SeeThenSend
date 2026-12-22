"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ProblemNotice } from "@/components/problem-notice";
import { Picture } from "@/components/proof/picture";
import { ProofFrame } from "@/components/proof/proof-frame";
import { Button } from "@/components/ui/button";
import type { Schema } from "@/lib/api/client";
import { pictureCaption } from "@/lib/copy/tryon";
import { useCommand } from "@/lib/use-command";
import { cn } from "@/lib/utils";

type StudyAnswer = Schema<"StudyAnswer">;
type ImageRef = Schema<"ImageRef">;

const DECISIONS: [StudyAnswer["decision"], string][] = [
  ["send", "Send it"],
  ["swap", "Send another colour"],
  ["cancel", "Cancel it"],
];

const [LOWEST, HIGHEST] = ["Not sure at all", "Completely sure"];
const SURENESS = [
  { value: 1, end: LOWEST },
  { value: 2 },
  { value: 3 },
  { value: 4 },
  { value: 5 },
  { value: 6 },
  { value: 7, end: HIGHEST },
];
const AN_HOUR = 3_600_000;

/** The study does not tell which kind of picture this is. Its description does, as it must for every try-on. */
const captionOf = (image: ImageRef) =>
  pictureCaption({
    kind: image.alt.startsWith("AI-generated try-on") ? "on_model" : "garment",
    image,
    note: null,
    recorded_at: null,
  });

type StudyTrialProps = {
  order: Schema<"StudyTrial">;
  onAnswer: (answer: StudyAnswer) => Promise<void>;
};

/** One pretend order. Whatever the message shows, everything else is the same. */
export function StudyTrial({ order: { trial, message_text, picture }, onAnswer }: StudyTrialProps) {
  const id = useId();
  const [decision, setDecision] = useState<StudyAnswer["decision"] | null>(null);
  const [sureness, setSureness] = useState<number | null>(null);
  const isAnswered = decision !== null && sureness !== null;

  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = performance.now();
  }, []);

  const send = useCommand(async () => {
    if (!isAnswered) return;
    const elapsed_ms = Math.min(Math.round(performance.now() - shownAt.current), AN_HOUR);
    await onAnswer({ trial, decision, sureness, elapsed_ms });
  });

  return (
    <>
      <div className="grid gap-4 px-4 py-5">
        <p data-slot="message" className="bg-paper px-4 py-3.5 text-lead">
          {message_text}
        </p>
        {picture && (
          <figure className="grid gap-2">
            <ProofFrame className="h-[clamp(200px,45svh,420px)]">
              <Picture image={picture} />
            </ProofFrame>
            <figcaption className="text-small text-caption">{captionOf(picture)}</figcaption>
          </figure>
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send.run();
        }}
        className="grid gap-6 border-t border-hairline bg-paper px-4 pt-5 pb-8"
      >
        <fieldset className="grid gap-2">
          <legend className="pb-2.5 font-semibold">Your answer</legend>
          {DECISIONS.map(([value, text]) => (
            <label
              key={value}
              className="flex min-h-13 cursor-pointer items-center gap-3 px-3.5 inset-ring inset-ring-control outline-offset-3 outline-ink has-checked:inset-ring-2 has-checked:inset-ring-ink has-focus-visible:outline-2"
            >
              <input
                type="radio"
                name={`${id}-decision`}
                checked={decision === value}
                onChange={() => setDecision(value)}
                className="size-5 shrink-0 cursor-pointer accent-ink outline-none"
              />
              {text}
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend className="pb-2.5 font-semibold">
            How sure are you that you would accept and pay for this parcel at your door?
          </legend>
          <div className="grid grid-cols-7">
            {SURENESS.map(({ value, end }) => (
              <label
                key={value}
                className="relative flex min-h-13 items-center justify-center border border-control font-semibold outline-offset-3 outline-ink not-first:-ml-px has-checked:z-10 has-checked:border-ink has-checked:bg-ink has-checked:text-paper has-focus-visible:z-10 has-focus-visible:outline-2"
              >
                <input
                  type="radio"
                  name={`${id}-sureness`}
                  checked={sureness === value}
                  onChange={() => setSureness(value)}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                  {...(end && { "aria-label": `${value}, ${end.toLowerCase()}` })}
                />
                {value}
              </label>
            ))}
          </div>
          <p aria-hidden className="flex justify-between pt-1.5 text-small text-caption">
            <span>{LOWEST}</span>
            <span>{HIGHEST}</span>
          </p>
        </fieldset>

        {send.error && <ProblemNotice error={send.error} side="shopper" doing="sending" />}
        <div className="grid gap-1.5">
          <Button
            type="submit"
            focusableWhenDisabled
            disabled={!isAnswered || send.isClosed}
            {...(!isAnswered && { "aria-describedby": `${id}-missing` })}
          >
            {send.isRunning ? "Saving…" : "Next"}
          </Button>
          <p id={`${id}-missing`} className={cn("text-center text-small text-caption", isAnswered && "invisible")}>
            Answer both to go on.
          </p>
        </div>
      </form>
    </>
  );
}
