"use client";

import Link from "next/link";
import { useState } from "react";
import { Loading } from "@/components/loading";
import { ProblemPage } from "@/components/problem-notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { takeFocus } from "@/lib/focus";
import { fullDate } from "@/lib/format";
import { useBefore } from "@/lib/motion/use-before";
import { Consent } from "./consent";
import { useStudy } from "./study-data";
import { StudyTrial } from "./study-trial";

const NOT_OPEN = { type: "/problems/experiment-not-ready", problem: undefined } as const;

/** The text to agree with, six pretend orders, the thanks. What it found is not mentioned before the last answer. */
export function Study() {
  const { study, hasPlace, session, error, ...does } = useStudy();
  const order = session?.trials.find(({ trial }) => !session.answered.includes(trial));
  const [before] = useBefore(order?.trial ?? null, Object.is);
  // The button that was pressed went away with its order. On a page that just opened nobody pressed anything.
  const titleRef = before === null ? undefined : takeFocus;

  const problem = study && !study.ready ? NOT_OPEN : error;
  if (problem) {
    return (
      <ProblemPage error={problem} side="shopper">
        {problem.type === NOT_OPEN.type ? (
          <Link href="/" className={buttonVariants()}>
            Go to the start
          </Link>
        ) : (
          <Button onClick={does.reload}>Try again</Button>
        )}
      </ProblemPage>
    );
  }
  if (!study || hasPlace === undefined || (hasPlace && !session)) {
    return (
      <Loading label="Opening the study">
        <div className="grid gap-4 px-4 py-5">
          <div className="h-28 bg-paper" />
          <div className="h-80 bg-photo" />
        </div>
      </Loading>
    );
  }
  if (!session) {
    return (
      <Consent consent={study.consent} titleRef={titleRef} onStart={does.start} onOutdated={does.rereadText}>
        <ClosedNote endsAt={study.ends_at} />
      </Consent>
    );
  }
  if (!order) {
    return (
      <div className="grid gap-2 px-4 py-12">
        <h1 ref={titleRef} tabIndex={-1} className="text-section">
          Thank you.
        </h1>
        <p className="text-lead">That was the last of the six orders.</p>
        <Link href="/evidence#study" className={buttonVariants({ variant: "outline", className: "mt-3 justify-self-start" })}>
          See what people answered
        </Link>
      </div>
    );
  }
  return (
    <div key={order.trial}>
      <div className="grid gap-3 px-4 pt-5">
        <h1 ref={titleRef} tabIndex={-1} className="text-screen">
          <span className="sr-only">Order </span>
          {order.trial} of {session.trials.length}
        </h1>
        <ClosedNote endsAt={study.ends_at} />
      </div>
      <StudyTrial order={order} onAnswer={does.answer} />
    </div>
  );
}

/** The backend decides what counts, by its own clock. This only says so. */
function ClosedNote({ endsAt }: { endsAt: string }) {
  const [now] = useState(() => new Date());
  if (now < new Date(endsAt)) return null;
  return (
    <p className="border-l-4 border-ink bg-paper px-3.5 py-2.5 text-small">
      The study closed on {fullDate(endsAt)}. You can still take it, but your answers aren&apos;t counted.
    </p>
  );
}
