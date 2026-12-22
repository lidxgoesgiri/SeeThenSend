"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ProblemNotice } from "@/components/problem-notice";
import { Button, TextButton } from "@/components/ui/button";
import type { Schema } from "@/lib/api/client";
import { takeFocus } from "@/lib/focus";
import { useCommand } from "@/lib/use-command";

type AnswerBarProps = {
  order: Schema<"ShopperOrder">;
  option: Schema<"ShopperOption">;
  onAnswer: (answer: Schema<"Answer">) => Promise<void>;
};

/**
 * It stays in reach while the page scrolls, except on a screen so low that it would cover half of it. What can get the
 * focus above it has a `scroll-mb`, so that it never ends up behind it.
 */
export function AnswerBar({ order, option, onAnswer }: AnswerBarProps) {
  const [hasReported, setReported] = useState(false);
  const send = useCommand(() => onAnswer({ answer: "send", variant_id: option.variant_id }));
  const report = useCommand(async () => {
    await onAnswer({ answer: "address_wrong" });
    setReported(true);
  });
  const error = send.error ?? report.error;
  const isClosed = send.isClosed || report.isClosed;

  return (
    <div
      data-slot="answer-bar"
      className="bottom-0 z-10 grid gap-1 border-t border-hairline bg-paper px-4 pt-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] [@media(min-height:480px)]:sticky"
    >
      {error && <ProblemNotice error={error} side="shopper" doing="sending" />}
      <Button focusableWhenDisabled disabled={isClosed} onClick={() => send.run()}>
        {send.isRunning ? "Sending…" : `Send it in ${option.color_name}`}
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <ConfirmDialog
          trigger={(asks) => (
            <TextButton disabled={isClosed} {...asks}>
              Cancel my order
            </TextButton>
          )}
          title="Cancel your order?"
          confirm="Cancel my order"
          running="Cancelling…"
          keep="Keep it"
          side="shopper"
          onConfirm={() => onAnswer({ answer: "cancel" })}
        >
          {`${order.store_name} won't send it, and there is nothing to pay. You can't undo this.`}
        </ConfirmDialog>
        {order.attention === "address" ? (
          <p tabIndex={-1} ref={hasReported ? takeFocus : undefined} className="py-3 text-small text-caption">
            Wrong address reported
          </p>
        ) : (
          <TextButton focusableWhenDisabled disabled={isClosed} onClick={() => report.run()}>
            {report.isRunning ? "Telling the store…" : "My address is wrong"}
          </TextButton>
        )}
      </div>
    </div>
  );
}
