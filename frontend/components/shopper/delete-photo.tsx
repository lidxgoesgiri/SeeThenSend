"use client";

import { useState } from "react";
import { ProblemNotice } from "@/components/problem-notice";
import { Button } from "@/components/ui/button";
import type { Schema } from "@/lib/api/client";
import { takeFocus } from "@/lib/focus";
import { moment } from "@/lib/format";
import { useCommand } from "@/lib/use-command";
import { useNow } from "@/lib/use-now";

type DeletePhotoProps = {
  photo: Schema<"PhotoState"> | null;
  /** The words on the button. */
  children: string;
  onDelete: () => Promise<void>;
};

/** Empty when there is no photo. */
export function DeletePhoto({ photo, children, onDelete }: DeletePhotoProps) {
  const now = useNow(60_000);
  const [isDeleted, setDeleted] = useState(false);
  const remove = useCommand(async () => {
    await onDelete();
    setDeleted(true);
  });

  if (!photo) {
    return isDeleted ? (
      <p tabIndex={-1} ref={takeFocus}>
        Your photo and previews are deleted.
      </p>
    ) : null;
  }
  return (
    <div className="grid justify-items-start gap-2">
      <p>We delete your photo and the previews {moment(photo.delete_after, now)}.</p>
      {remove.error && <ProblemNotice error={remove.error} side="shopper" doing="sending" />}
      <Button size="small" variant="outline" focusableWhenDisabled disabled={remove.isClosed} onClick={() => remove.run()}>
        {remove.isRunning ? "Deleting…" : children}
      </Button>
    </div>
  );
}
