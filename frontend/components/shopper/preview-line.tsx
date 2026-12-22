"use client";

import { Camera } from "lucide-react";
import type { ReactNode, Ref } from "react";
import useSWR from "swr";
import { ProblemNotice } from "@/components/problem-notice";
import { Button, TextButton } from "@/components/ui/button";
import { api, type ApiError } from "@/lib/api/client";
import type { otherColourLine, PreviewLine as Line, Showing } from "@/lib/preview";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

/** What can take the focus when the control that had it is gone. */
export type PreviewSlot = "news" | "preview-button" | "preview-link";

type PreviewLineProps = {
  ref: Ref<HTMLDivElement>;
  caption: string;
  line: Line;
  /** News about a colour that is not on screen. */
  other: ReturnType<typeof otherColourLine>;
  /** When the try-on that is being made was ordered, by the clock of this device. */
  madeSince: number | null;
  error: ApiError | null;
  isStarting: boolean;
  isClosed: boolean;
  onButton: (does: NonNullable<Line["button"]>["does"]) => void;
  onShow: (showing: Showing) => void;
  onSeeOther: (variantId: string) => void;
};

export function PreviewLine(props: PreviewLineProps) {
  const { ref, caption, line, other, madeSince, error, isStarting, isClosed, onButton, onShow, onSeeOther } = props;
  const { button, news, isOnlySpoken, details, link } = line;
  return (
    <div ref={ref} className="grid grid-cols-1 gap-x-3 gap-y-2 text-small leading-snug">
      <div className="flex items-start justify-between gap-3">
        <p className="text-caption">{caption}</p>
        {button && (
          <Button
            data-slot="preview-button"
            size="small"
            variant="outline"
            className="shrink-0 gap-2 whitespace-nowrap"
            focusableWhenDisabled
            disabled={isClosed}
            onClick={() => onButton(button.does)}
          >
            {button.does === "add-photo" && <Camera aria-hidden />}
            {isStarting ? "Starting…" : button.text}
          </Button>
        )}
      </div>
      {error && <ProblemNotice error={error} side="shopper" doing="sending" />}
      <News text={other?.text ?? ""}>
        {other && (
          <TextButton className="-my-2.5 ml-2" onClick={() => onSeeOther(other.variantId)}>
            {other.button}
          </TextButton>
        )}
      </News>
      <News text={news} slot="news" isOnlySpoken={isOnlySpoken}>
        {madeSince !== null && <Wait since={madeSince} />} {details}
      </News>
      {link && (
        <TextButton data-slot="preview-link" className="-my-1.5 justify-self-start" onClick={() => onShow(link.to)}>
          {link.text}
        </TextButton>
      )}
    </div>
  );
}

type NewsProps = { text: string; slot?: PreviewSlot; isOnlySpoken?: boolean; children: ReactNode };

/** Always there, so that a screen reader notices when it starts to say something. */
const News = ({ text, slot, isOnlySpoken = false, children }: NewsProps) => (
  <p className={cn(!text && "sr-only")}>
    <span role="status" data-slot={slot} tabIndex={-1} className={cn("font-semibold", isOnlySpoken && "sr-only")}>
      {text}
    </span>{" "}
    {children}
  </p>
);

/** The seconds that really went by. Nobody knows how many are left, so nothing here pretends to. */
function Wait({ since }: { since: number }) {
  const now = useNow(1000);
  const { data: evidence } = useSWR("evidence/tryons", api.tryOnEvidence);
  const seconds = Math.max(0, Math.floor((now.getTime() - since) / 1000));
  const { n, p50_ms: half } = evidence?.latency ?? { n: 0, p50_ms: null };
  return (
    <>
      <span>
        <span className="tabular-nums">{seconds}</span> s so far.
      </span>
      {n >= 5 && half !== null && ` Half are ready in ${Math.round(half / 1000)} s.`}
    </>
  );
}
