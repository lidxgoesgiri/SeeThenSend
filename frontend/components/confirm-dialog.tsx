"use client";

import { createContext, useContext, useRef, useState, type ReactElement, type RefObject } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useCommand } from "@/lib/use-command";
import { ProblemNotice } from "./problem-notice";

/** Where questions open: inside the phone on the store's screen, over the whole page everywhere else. */
export const DialogHome = createContext<RefObject<HTMLElement | null> | undefined>(undefined);

type ConfirmDialogProps = {
  trigger: ReactElement;
  title: string;
  children: string;
  confirm: string;
  /** The same words while it is being done, like "Cancelling…". */
  running: string;
  keep: string;
  side: "store" | "shopper";
  onConfirm: () => Promise<void>;
};

/** For what cannot be undone. It stays open until it is done, and says so when it did not work. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const { trigger, title, children, confirm, running, keep, side, onConfirm } = props;
  const home = useContext(DialogHome);
  const [isOpen, setOpen] = useState(false);
  const isDone = useRef(false);
  const command = useCommand(async () => {
    await onConfirm();
    isDone.current = true;
    setOpen(false);
  });

  return (
    <AlertDialog open={isOpen} onOpenChange={setOpen}>
      <AlertDialogTrigger render={trigger} />
      {/* Once it is done, what it led to takes the focus. */}
      <AlertDialogContent container={home} finalFocus={() => !isDone.current}>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{children}</AlertDialogDescription>
        {command.error && <ProblemNotice error={command.error} side={side} doing="sending" />}
        <div className="grid gap-2">
          <Button variant="danger" focusableWhenDisabled disabled={command.isClosed} onClick={() => command.run()}>
            {command.isRunning ? running : confirm}
          </Button>
          <AlertDialogCancel>{keep}</AlertDialogCancel>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
