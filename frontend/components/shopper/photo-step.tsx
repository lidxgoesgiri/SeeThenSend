"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { ProblemNotice } from "@/components/problem-notice";
import { Button, buttonVariants, TextButton } from "@/components/ui/button";
import { ApiError, type Schema } from "@/lib/api/client";
import { problemText } from "@/lib/copy/problems";
import { takeFocus } from "@/lib/focus";
import { count } from "@/lib/format";
import { preparePhoto } from "@/lib/photo";
import { useCommand } from "@/lib/use-command";
import { cn } from "@/lib/utils";

type ProblemType = ApiError["type"];
type Field = "photo" | "consent" | "code";
type Complaints = { [Name in Field]?: string | undefined };

const words = (type: ProblemType) => problemText({ type, problem: undefined }, { side: "shopper", doing: "sending" });

const ENTER_CODE = "Enter the access code. It's in the testing instructions.";

/** Which field has to change before the same request can work. */
const FIELD: Partial<Record<ProblemType, Field>> = {
  "/problems/unsupported-image": "photo",
  "/problems/unsupported-media": "photo",
  "/problems/payload-too-large": "photo",
  "/problems/photo-too-small": "photo",
  "/problems/photo-missing": "photo",
  "/problems/consent-required": "consent",
  "/problems/access-code-invalid": "code",
};

type PhotoStepProps = {
  Title: "h1" | "h2";
  order: Schema<"ShopperOrder">;
  colour: string;
  /** A photo was chosen. It is still on this device only. */
  hasPhoto: boolean;
  onPhoto: (photo: Blob) => void;
  onSend: (accessCode: string) => Promise<void>;
  onLeave: () => void;
  /** The way out for somebody who has no photo at hand. Null when there is no example for this colour. */
  onSample: (() => void) | null;
};

export function PhotoStep({ Title, order, colour, hasPhoto, onPhoto, onSend, onLeave, onSample }: PhotoStepProps) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [isReading, setReading] = useState(false);
  const [isAgreed, setAgreed] = useState(false);
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState<Complaints>({});
  const { needs_code, remaining } = order.live_tryon;

  function complain(complaints: Complaints) {
    flushSync(() => setWrong(complaints));
    form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }

  const forgive = (name: Field) => setWrong((now) => ({ ...now, [name]: undefined }));

  const send = useCommand(async () => {
    try {
      await onSend(code.trim());
    } catch (cause) {
      const field = cause instanceof ApiError ? FIELD[cause.type] : undefined;
      if (!field || !(cause instanceof ApiError)) throw cause;
      if (field === "consent") setAgreed(false);
      // Without a code nothing was wrong with it: the open previews ran out while this page was read.
      complain({ [field]: field === "code" && !code.trim() ? ENTER_CODE : words(cause.type) });
    }
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const missing: Complaints = {
      ...(!hasPhoto && { photo: words("/problems/photo-missing") }),
      ...(!isAgreed && { consent: words("/problems/consent-required") }),
      ...(needs_code && !code.trim() && { code: ENTER_CODE }),
    };
    complain(missing);
    if (Object.keys(missing).length === 0) void send.run();
  }

  async function read(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setReading(true);
    const prepared = await preparePhoto(file);
    setReading(false);
    input.value = ""; // so that the same file can be chosen again
    if ("problem" in prepared) return complain({ photo: words(prepared.problem) });
    forgive("photo");
    onPhoto(prepared.blob);
  }

  const field = (name: Field) => ({
    id: `${id}-${name}`,
    "aria-invalid": wrong[name] !== undefined,
    ...(wrong[name] && { "aria-describedby": `${id}-${name}-wrong` }),
  });
  const complaint = (name: Field) =>
    wrong[name] && (
      <p id={`${id}-${name}-wrong`} className="text-small font-semibold text-danger">
        {wrong[name]}
      </p>
    );

  return (
    <form
      ref={form}
      noValidate
      onSubmit={submit}
      className="grid grid-cols-1 gap-4 border-t border-hairline bg-paper px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
    >
      <div>
        <Title ref={takeFocus} tabIndex={-1} className="text-screen">
          Add your photo
        </Title>
        <p>One adult, facing the camera, full length if you can.</p>
        <p>Your preview will be in {colour}.</p>
        {order.photo && <p>This replaces your photo and the previews made from it.</p>}
      </div>

      <div className="grid gap-1.5">
        <label
          className={cn(
            buttonVariants({ variant: "outline" }),
            "relative cursor-pointer outline-offset-3 outline-ink has-focus-visible:outline-2",
          )}
        >
          <input
            {...field("photo")}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            onChange={(event) => void read(event.currentTarget)}
          />
          {isReading ? "Reading your photo…" : hasPhoto ? "Choose another photo" : "Choose a photo"}
        </label>
        {complaint("photo")}
      </div>

      <div className="grid gap-1.5">
        {complaint("consent")}
        <label className="flex gap-3 text-small leading-snug">
          <input
            {...field("consent")}
            type="checkbox"
            checked={isAgreed}
            onChange={(event) => {
              setAgreed(event.currentTarget.checked);
              forgive("consent");
            }}
            className="size-6 shrink-0 accent-ink"
          />
          {order.consent.text}
        </label>
      </div>

      {needs_code && (
        <div className="grid justify-items-start gap-1.5">
          <label htmlFor={field("code").id} className="font-semibold">
            Access code
          </label>
          <p className="text-small text-caption">
            The open previews are used up. Judges: the code is in the testing instructions.
          </p>
          <input
            {...field("code")}
            type="text"
            value={code}
            onChange={(event) => {
              setCode(event.currentTarget.value);
              forgive("code");
            }}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            className="min-h-13 w-full bg-paper px-3 inset-ring inset-ring-control"
          />
          {complaint("code")}
        </div>
      )}

      {send.error && <ProblemNotice error={send.error} side="shopper" doing="sending" />}
      <div className="grid gap-1">
        <Button type="submit" focusableWhenDisabled disabled={send.isClosed || isReading}>
          {send.isRunning ? "Sending your photo…" : "Make my preview"}
        </Button>
        <div className="flex items-center justify-between gap-4">
          <TextButton onClick={onLeave}>Not now</TextButton>
          <p className="text-small text-caption">{count(remaining, "live preview")} {needs_code ? "with the code" : "left"}</p>
        </div>
        {onSample && (
          <TextButton className="justify-self-start" onClick={onSample}>
            {needs_code ? "No code?" : "No photo at hand?"} See it on an example shopper.
          </TextButton>
        )}
      </div>
    </form>
  );
}
