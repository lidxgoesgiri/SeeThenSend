"use client";

import { ChevronDown } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type FormEvent } from "react";
import { useSWRConfig } from "swr";
import { Loading } from "@/components/loading";
import { ProblemNotice } from "@/components/problem-notice";
import { labelOf } from "@/components/proof/status-tag";
import { Button } from "@/components/ui/button";
import { api, type Schema } from "@/lib/api/client";
import { NO_ANSWER, waitsWith, waitText } from "@/lib/copy/rules";
import { rupees } from "@/lib/format";
import { dropStamp } from "@/lib/motion/stamp";
import { useCommand } from "@/lib/use-command";
import { cn } from "@/lib/utils";
import { StartStore } from "./start-store";
import { useSettings, useStoreToken } from "./store-data";
import { StoreProblem } from "./store-problem";

type Settings = Schema<"Settings">;
type Field = keyof Settings;
/** What stands on the screen. An amount is text there, and may be anything. */
type Draft = Omit<Settings, keyof typeof MOST> & Record<keyof typeof MOST, string>;

/** The largest amounts the backend takes. */
const MOST = { hold_min_total_inr: 1_000_000, rto_cost_inr: 10_000 };

const TEXT = "text-[clamp(1.25rem,2vw,1.625rem)] leading-snug tracking-tight";
const NOTE = "text-body tracking-normal";

/** How the store holds its orders, as four sentences with the choices inside. */
export function Rules() {
  const { data: settings, error, mutate } = useSettings();
  if (error && !settings) return <StoreProblem error={error} reload={() => mutate()} />;
  return (
    <div className="mx-auto grid max-w-400 gap-5 px-4 pt-5 pb-10 lg:px-6">
      <h1 className="text-screen">Rules</h1>
      {settings ? <RulesForm settings={settings} /> : <EmptyForm />}
    </div>
  );
}

/** Nothing is no amount, and least of all ₹0: the backend refuses it like any other mistake. */
function amountIn(text: string): number {
  const written = text.replace(/[₹,\s]/g, "");
  return written === "" ? NaN : Number(written);
}

function RulesForm({ settings }: { settings: Settings }) {
  const id = useId();
  const token = useStoreToken();
  const { mutate } = useSWRConfig();
  const [edits, setEdits] = useState<Partial<Draft>>({});
  /** Changed since the rules were last sent. What the backend answered says nothing about these. */
  const [open, setOpen] = useState<string[]>([]);
  const [isSaved, setSaved] = useState(false);
  const mark = useRef<HTMLSpanElement>(null);
  const row = useRef<HTMLDivElement>(null);

  const { hold_min_total_inr, rto_cost_inr } = settings;
  const draft: Draft = {
    ...settings,
    hold_min_total_inr: String(hold_min_total_inr),
    rto_cost_inr: String(rto_cost_inr),
    ...edits,
  };
  const change = <Name extends Field>(field: Name) => (value: Draft[Name]) => {
    setEdits({ ...edits, [field]: value });
    setOpen([...open, field]);
  };

  const save = useCommand(async () => {
    setOpen([]);
    setSaved(false);
    const saved = await api.saveSettings(token, {
      ...draft,
      hold_min_total_inr: amountIn(draft.hold_min_total_inr),
      rto_cost_inr: amountIn(draft.rto_cost_inr),
    });
    void mutate("settings", saved, { revalidate: false });
    setSaved(true);
  });
  const refused = (save.error?.problem?.errors ?? []).map(({ field }) => field).filter((field) => !open.includes(field));
  const problem = save.error?.type === "/problems/invalid-request" && refused.length === 0 ? null : save.error;

  const isStamped = isSaved && open.length === 0;
  useLayoutEffect(() => {
    if (isStamped) dropStamp(mark.current, row.current);
  }, [isStamped]);

  function submit(event: FormEvent) {
    event.preventDefault();
    void save.run();
  }

  /** The connections between an amount and what is written under it. */
  const amount = (field: keyof typeof MOST) => ({
    id: `${id}-${field}`,
    most: MOST[field],
    value: draft[field],
    onWrite: change(field),
    isRefused: refused.includes(field),
  });

  return (
    <form noValidate onSubmit={submit} className={cn(TEXT, "grid justify-items-start gap-4.5")}>
      <AmountRule {...amount("hold_min_total_inr")} before="Hold cash on delivery orders of" after=" or more." />
      <label className="block">
        Wait{" "}
        <Pick
          options={waitsWith(settings.answer_window_minutes).map((value) => ({ value, text: waitText(value) }))}
          value={draft.answer_window_minutes}
          onPick={change("answer_window_minutes")}
        />{" "}
        for an answer.
      </label>
      <div>
        <label className="block">
          If nobody answers,{" "}
          <span className="whitespace-nowrap">
            <Pick
              options={NO_ANSWERS}
              value={draft.no_answer_action}
              onPick={change("no_answer_action")}
              aria-describedby={`${id}-late`}
            />
            .
          </span>
        </label>
        <p id={`${id}-late`} role="status" className={cn(NOTE, "text-caption")}>
          {draft.no_answer_action !== "keep" && "This also applies to orders already past their time."}
        </p>
      </div>
      <AmountRule
        {...amount("rto_cost_inr")}
        before="Count a refused parcel as"
        after="."
        hint="Your estimate. It is only used to add up savings."
      />

      <div ref={row} data-slot="save" className="flex min-h-15 flex-wrap items-center gap-x-4.5 gap-y-2 text-body tracking-normal">
        <Button type="submit" className="min-w-36" focusableWhenDisabled disabled={save.isClosed}>
          {save.isRunning ? "Saving…" : "Save rules"}
        </Button>
        <p role="status">
          {isStamped && (
            <span ref={mark} data-slot="stamp" className={cn(labelOf("sent"), "origin-[20%_50%]")}>
              Saved
            </span>
          )}
        </p>
      </div>
      {problem && (
        <div className={NOTE}>
          <ProblemNotice error={problem} side="store" doing="sending">
            {problem.type === "/problems/unauthorized" && <StartStore>Start a new one</StartStore>}
          </ProblemNotice>
        </div>
      )}
    </form>
  );
}

/** Inside a sentence: what can be changed is bold, on a line that is still open. */
const BLANK =
  "relative inline-flex min-h-11 items-center border-0 border-b-2 border-dashed border-control font-bold outline-offset-3 outline-ink has-focus-visible:outline-2 has-aria-invalid:border-danger";

type AmountRuleProps = {
  id: string;
  before: string;
  after: string;
  hint?: string;
  most: number;
  value: string;
  onWrite: (value: string) => void;
  isRefused: boolean;
};

function AmountRule({ id, before, after, hint, most, value, onWrite, isRefused }: AmountRuleProps) {
  const notes = [hint && `${id}-hint`, isRefused && `${id}-refused`].filter(Boolean).join(" ");
  return (
    <div>
      <label className="block">
        {before}{" "}
        <span className="whitespace-nowrap">
          <span className={BLANK}>
            ₹
            <span className="relative">
              {/* As wide as what is written, with room for the cursor. */}
              <span className="invisible pr-0.5 whitespace-pre">{value || "0"}</span>
              <input
                inputMode="numeric"
                autoComplete="off"
                maxLength={12}
                value={value}
                onChange={(event) => onWrite(event.currentTarget.value)}
                aria-invalid={isRefused}
                className="absolute inset-0 w-full bg-transparent outline-none"
                {...(notes && { "aria-describedby": notes })}
              />
            </span>
          </span>
          {after}
        </span>
      </label>
      {hint && (
        <p id={`${id}-hint`} className={cn(NOTE, "text-caption")}>
          {hint}
        </p>
      )}
      {isRefused && (
        <p id={`${id}-refused`} className={cn(NOTE, "font-semibold text-danger")}>
          Use a whole amount from ₹0 to {rupees(most)}.
        </p>
      )}
    </div>
  );
}

type Option<Value> = { value: Value; text: string };

const NO_ANSWERS: Option<Settings["no_answer_action"]>[] = [
  { value: "keep", text: NO_ANSWER.keep },
  { value: "release", text: NO_ANSWER.release },
  { value: "cancel", text: NO_ANSWER.cancel },
];

type PickProps<Value> = Omit<ComponentProps<"select">, "value"> & {
  options: Option<Value>[];
  value: Value;
  onPick: (value: Value) => void;
};

/** The chosen words stand in the sentence, as wide as they are. The real list lies over them, unseen. */
function Pick<Value extends string | number>({ options, value, onPick, ...props }: PickProps<Value>) {
  return (
    <span className={cn(BLANK, "gap-1")}>
      <span aria-hidden>{options.find((option) => option.value === value)?.text}</span>
      <ChevronDown aria-hidden className="size-5" />
      <select
        value={value}
        onChange={(event) => {
          const picked = options.find((option) => String(option.value) === event.currentTarget.value);
          if (picked) onPick(picked.value);
        }}
        className="absolute inset-0 size-full cursor-pointer text-body font-normal opacity-0"
        {...props}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.text}
          </option>
        ))}
      </select>
    </span>
  );
}

const EmptyForm = () => (
  <Loading label="Loading the rules">
    <div className="grid gap-4.5">
      {["w-104", "w-76", "w-120", "w-88"].map((width) => (
        <div key={width} className={cn("h-11 max-w-full bg-photo", width)} />
      ))}
    </div>
  </Loading>
);
