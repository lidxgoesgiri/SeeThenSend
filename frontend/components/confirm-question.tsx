import { useRef, type RefObject } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useCommand } from "@/lib/use-command";
import { ProblemNotice } from "./problem-notice";

export type Question = {
  title: string;
  children: string;
  confirm: string;
  /** The same words while it is being done, like "Cancelling…". */
  running: string;
  keep: string;
  /** False when it does what the order was placed for. */
  isHarmful?: boolean;
  side: "store" | "shopper";
  onConfirm: () => Promise<void>;
};

type ConfirmQuestionProps = Question & {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  container: RefObject<HTMLElement | null> | undefined;
  /** What asked it, and gets the focus back when nothing was done. */
  asker: HTMLElement | null;
};

/** It stays open until it is done, and says so when it did not work. */
export function ConfirmQuestion(props: ConfirmQuestionProps) {
  const { title, children, confirm, running, keep, isHarmful = true, side, onConfirm } = props;
  const { isOpen, onOpenChange, container, asker } = props;
  const isDone = useRef(false);
  const way = useRef<HTMLButtonElement>(null);
  const command = useCommand(async () => {
    await onConfirm();
    isDone.current = true;
    onOpenChange(false);
  });

  return (
    <AlertDialog open={isOpen} onOpenChange={onOpenChange}>
      {/* Enter pressed once too often changes nothing. Once it is done, what it led to takes the focus. */}
      <AlertDialogContent container={container} initialFocus={way} finalFocus={() => !isDone.current && asker}>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{children}</AlertDialogDescription>
        {command.error && <ProblemNotice error={command.error} side={side} doing="sending" />}
        <div className="grid gap-2">
          <Button
            variant={isHarmful ? "danger" : "primary"}
            focusableWhenDisabled
            disabled={command.isClosed}
            onClick={() => command.run()}
          >
            {command.isRunning ? running : confirm}
          </Button>
          <AlertDialogCancel ref={way}>{keep}</AlertDialogCancel>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
