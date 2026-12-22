"use client";

import { createContext, useContext, useEffect, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { ApiError } from "@/lib/api/client";
import { useCommand } from "@/lib/use-command";
import type { ConfirmQuestion, Question } from "./confirm-question";
import { ProblemNotice } from "./problem-notice";

/** Where questions open: inside the phone on the store's screen, over the whole page everywhere else. */
export const DialogHome = createContext<RefObject<HTMLElement | null> | undefined>(undefined);

/** A sixth of the scripts on the shopper's page, for a question that few people ask for. */
async function loadDialog() {
  try {
    return (await import("./confirm-question")).ConfirmQuestion;
  } catch {
    throw new ApiError("offline");
  }
}

type ConfirmDialogProps = Question & {
  /** The button that asks. */
  trigger: (asks: { onClick: (event: MouseEvent<HTMLElement>) => void; "aria-haspopup": "dialog" }) => ReactNode;
};

/** For what cannot be undone. The dialog comes after the page, or at the latest when it is asked for. */
export function ConfirmDialog({ trigger, ...question }: ConfirmDialogProps) {
  const [Dialog, setDialog] = useState<typeof ConfirmQuestion>();
  const [isOpen, setOpen] = useState(false);
  const [asker, setAsker] = useState<HTMLElement | null>(null);
  const home = useContext(DialogHome);
  const ask = useCommand(async () => {
    const loaded = Dialog ?? (await loadDialog());
    setDialog(() => loaded);
    setOpen(true);
  });

  useEffect(() => {
    loadDialog().then(
      (loaded) => setDialog(() => loaded),
      () => {}, // Then it is asked for again.
    );
  }, []);

  return (
    <>
      {ask.error && (
        <div className="basis-full">
          <ProblemNotice error={ask.error} side={question.side} doing="reading" />
        </div>
      )}
      {trigger({
        "aria-haspopup": "dialog",
        onClick: (event) => {
          setAsker(event.currentTarget);
          ask.run();
        },
      })}
      {Dialog && <Dialog {...question} isOpen={isOpen} onOpenChange={setOpen} container={home} asker={asker} />}
    </>
  );
}
