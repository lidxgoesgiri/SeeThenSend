"use client";

import { useState, type ReactNode } from "react";
import useSWR from "swr";
import { WaitNote } from "@/components/loading";
import { ProblemNotice } from "@/components/problem-notice";
import { TextButton } from "@/components/ui/button";
import { api, type ApiError, type Schema } from "@/lib/api/client";
import { colour, ENOUGH_PEOPLE, ENOUGH_RUNS, failures, speed, study, type Measures } from "@/lib/evidence";
import { fullDate } from "@/lib/format";
import { REPOSITORY } from "@/lib/site";
import { Report } from "./report";

const FEW_RUNS = "Not enough runs yet.";
const FEW_PEOPLE = "Not enough people yet.";

/** What was measured, and what went wrong. The try-ons and the study come from two places, and neither waits. */
export function Evidence() {
  const tryOns = useSWR<Schema<"TryOnEvidence">, ApiError>("evidence/tryons", api.tryOnEvidence);
  return (
    <>
      <header className="grid justify-items-start gap-4 px-(--side) pt-10 pb-12 md:pt-16 md:pb-16">
        <h1 className="text-display">Measurements</h1>
        <p className="max-w-[48ch] text-lead">
          Every number says how many runs or people it comes from. Below {ENOUGH_RUNS} runs or {ENOUGH_PEOPLE} people we
          give none.
        </p>
        <div className="max-w-[60ch] text-small text-caption">
          <p>
            Every try-on is made with the Clothsy AI API. Recorded ones of the demo garments and live ones of visitors count
            together.
          </p>
          {/* This line is always there, so that nothing below it moves when the numbers arrive. */}
          <div className="min-h-[1lh]">
            {tryOns.data?.updated_at && <p>Last try-on: {fullDate(tryOns.data.updated_at)}.</p>}
            {!tryOns.data && !tryOns.error && <WaitNote label="Reading the measurements" className="text-ink" />}
          </div>
        </div>
        {!tryOns.data && tryOns.error && (
          <ProblemNotice error={tryOns.error} side="store" doing="reading">
            <TextButton onClick={() => void tryOns.mutate()}>Try again</TextButton>
          </ProblemNotice>
        )}
      </header>
      {(tryOns.data || !tryOns.error) && <TryOns evidence={tryOns.data} />}
      <StudyPart />
    </>
  );
}

type TryOnsProps = { evidence: Schema<"TryOnEvidence"> | undefined };

function TryOns({ evidence }: TryOnsProps) {
  const [times, colours, results] = [speed(evidence), colour(evidence), failures(evidence)];
  return (
    <>
      <Part id="speed" name="Speed" finding={times.finding} groups={[times]} missing={FEW_RUNS}>
        <p>
          Measured from the request to the finished picture, which is how long a shopper waits. Where we asked too rarely to
          know that moment, the time is left out.
        </p>
      </Part>
      <Part id="colour" name="Colour" finding={colours.finding} groups={[colours]} missing={FEW_RUNS}>
        <p>
          How far the colour on the person is from the colour of the garment photo, as ΔE00: 0 is the same colour. Shape,
          length and pattern are not measured.
        </p>
      </Part>
      <Part id="failed" name="What failed" finding={results.finding} groups={[results]} missing={FEW_RUNS}>
        <p>Every try-on that was started counts, also when the mistake was ours.</p>
      </Part>
    </>
  );
}

function StudyPart() {
  const { data, error, mutate } = useSWR<Schema<"StudyResults">, ApiError>("study", api.studyResults);
  const [now] = useState(() => new Date());
  const { finding, differences, ...sureness } = study(data, now);
  const compared = { title: "Difference in points", amount: sureness.amount, rows: differences };
  const day = data && fullDate(data.ends_at);
  const isClosed = data && now >= new Date(data.ends_at);

  return (
    <Part
      id="study"
      name="The study"
      finding={finding}
      groups={differences.length > 0 ? [sureness, compared] : [sureness]}
      missing={FEW_PEOPLE}
      problem={
        !data &&
        error && (
          <ProblemNotice error={error} side="store" doing="reading">
            <TextButton onClick={() => void mutate()}>Try again</TextButton>
          </ProblemNotice>
        )
      }
    >
      <p>
        Each person answers six pretend orders: two without a picture, two with the shop photo and two with the garment
        worn. Every time they say how sure they are that they would accept and pay for the parcel.
      </p>
      <p>
        These are stated intentions about pretend orders, not real parcels. The people are those who got the link, not a
        sample of shoppers.
      </p>
      <p>
        {day && `The study ${isClosed ? "closed" : "closes"} on ${day}. `}The question and the last day were set before the
        first answer.
      </p>
      <a
        href={`${REPOSITORY}/blob/main/docs/experiment-protocol.md`}
        className="inline-flex min-h-11 items-center justify-self-start font-medium underline-offset-4"
      >
        How the study works
      </a>
    </Part>
  );
}

type PartProps = {
  id: string;
  name: string;
  finding: string | undefined;
  groups: Measures[];
  missing: string;
  /** Stands in the place of the numbers. */
  problem?: ReactNode;
  /** How it was measured, and what it does not say. */
  children: ReactNode;
};

/** First what was found, then the numbers, then their limits. */
const Part = ({ id, name, finding, groups, missing, problem, children }: PartProps) => (
  <section id={id} className="border-t border-ink px-(--side) py-12 md:py-20">
    <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] xl:grid-rows-[auto_1fr] xl:gap-x-14">
      <h2 className="max-w-[20ch] text-section">
        <span className={finding ? "sr-only" : undefined}>
          {name}
          {finding && ". "}
        </span>
        {finding}
      </h2>
      <div className="xl:row-span-2">{problem || <Report groups={groups} missing={missing} />}</div>
      <div className="grid max-w-[48ch] gap-3">{children}</div>
    </div>
  </section>
);
