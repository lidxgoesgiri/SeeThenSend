"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode, type Ref } from "react";
import { flushSync } from "react-dom";
import { ProblemNotice } from "@/components/problem-notice";
import { Button } from "@/components/ui/button";
import { ApiError, type Schema } from "@/lib/api/client";
import { problemText } from "@/lib/copy/problems";
import { useCommand } from "@/lib/use-command";

const REFUSED = "/problems/consent-required";

type ConsentProps = {
  consent: Schema<"Consent">;
  titleRef: Ref<HTMLHeadingElement> | undefined;
  onStart: (consentVersion: string) => Promise<void>;
  /** This page was opened before the text was changed. */
  onOutdated: () => Promise<void>;
  /** What has to be known before anybody starts. */
  children: ReactNode;
};

export function Consent({ consent, titleRef, onStart, onOutdated, children }: ConsentProps) {
  const id = useId();
  const tick = useRef<HTMLInputElement>(null);
  const [isAgreed, setAgreed] = useState(false);
  const [isMissing, setMissing] = useState(false);

  function askForTick() {
    flushSync(() => {
      setAgreed(false);
      setMissing(true);
    });
    tick.current?.focus();
  }

  const start = useCommand(async () => {
    try {
      await onStart(consent.version);
    } catch (cause) {
      if (!(cause instanceof ApiError) || cause.type !== REFUSED) throw cause;
      await onOutdated();
      askForTick();
    }
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isAgreed) void start.run();
    else askForTick();
  }

  return (
    <form noValidate onSubmit={submit} className="grid gap-5 bg-paper px-4 pt-6 pb-8">
      <div className="grid gap-2">
        <h1 ref={titleRef} tabIndex={-1} className="text-section">
          Six pretend orders
        </h1>
        <p className="text-lead">Answer each one as if you had placed it.</p>
      </div>
      {children}
      <div className="grid gap-1.5">
        {isMissing && (
          <p id={`${id}-missing`} className="text-small font-semibold text-danger">
            {problemText({ type: REFUSED, problem: undefined }, { side: "shopper", doing: "sending" })}
          </p>
        )}
        <label className="flex gap-3 leading-snug">
          <input
            ref={tick}
            type="checkbox"
            checked={isAgreed}
            onChange={(event) => {
              setAgreed(event.currentTarget.checked);
              setMissing(false);
            }}
            aria-invalid={isMissing}
            {...(isMissing && { "aria-describedby": `${id}-missing` })}
            className="size-6 shrink-0 accent-ink"
          />
          {consent.text}
        </label>
      </div>
      {start.error && <ProblemNotice error={start.error} side="shopper" doing="sending" />}
      <Button type="submit" focusableWhenDisabled disabled={start.isClosed}>
        {start.isRunning ? "Starting…" : "Start"}
      </Button>
    </form>
  );
}
