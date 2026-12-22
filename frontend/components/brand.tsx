import { cn } from "@/lib/utils";

type MarkProps = { className?: string };

/** Waiting on the left, decided on the right, and the arrow that crosses over. */
export const LogoMark = ({ className }: MarkProps) => (
  <svg viewBox="4 4 56 56" fill="currentColor" aria-hidden="true" className={cn("shrink-0", className)}>
    <path
      className="fill-hold"
      d="M4 4h13v5.5H9.5V16H4ZM21.5 4h7v5.5h-7ZM4 20.5h5.5v8H4ZM4 35.5h5.5v8H4ZM4 48h5.5v6.5H17V60H4ZM21.5 54.5h7V60h-7Z"
    />
    <path d="M15.5 29.25H32v5.5H15.5ZM32 4h28v56H32V34.75h12.22l-4.86 4.86 3.89 3.89L54.75 32l-11.5-11.5-3.89 3.89 4.86 4.86H32Z" />
  </svg>
);

export const Brand = ({ className }: MarkProps) => (
  <p className={cn("flex items-center gap-2.5 text-[1.375rem] font-extrabold tracking-[-0.03em]", className)}>
    <LogoMark className="size-6" />
    <span>SeeThenSend</span>
  </p>
);
