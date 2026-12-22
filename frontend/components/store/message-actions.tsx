"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Schema } from "@/lib/api/client";
import { cn } from "@/lib/utils";

type MessageActionsProps = {
  /** Undefined while it is read again. */
  message: Schema<"Message"> | undefined;
  /** What comes before them. */
  children: ReactNode;
};

/** The store sends the message itself. This only hands it over. */
export function MessageActions({ message, children }: MessageActionsProps) {
  const [copy, setCopy] = useState<"idle" | "done" | "refused">("idle");
  const noteId = useId();

  useEffect(() => {
    if (copy !== "done") return;
    const timer = setTimeout(() => setCopy("idle"), 2000);
    return () => clearTimeout(timer);
  }, [copy]);

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopy("done");
    } catch {
      setCopy("refused");
    }
  }

  return (
    <>
      <div className="grid w-full gap-3 sm:flex sm:flex-wrap">
        {children}
        <Button
          variant="outline"
          className="min-w-38"
          disabled={!message}
          onClick={() => message && void copyText(message.text)}
        >
          {copy === "done" ? "Copied" : "Copy message"}
        </Button>
        <a
          {...(message && { href: message.whatsapp_url })}
          target="_blank"
          rel="noreferrer"
          aria-describedby={noteId}
          className={cn(buttonVariants({ variant: "outline" }), !message && "opacity-60")}
        >
          Send by chat
          <ArrowRight aria-hidden />
        </a>
      </div>
      <p id={noteId} role="status" className="text-small text-caption">
        {copy === "refused"
          ? "Copying didn't work. Select the text instead."
          : "Opens your chat app with the text filled in. You choose who gets it."}
      </p>
      <p role="status" className="sr-only">
        {copy === "done" && "The message is copied."}
      </p>
    </>
  );
}
