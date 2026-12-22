import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** For a link that should look like a button, put these classes on the link itself. */
export const buttonVariants = cva(
  "folds inline-flex items-center justify-center gap-2.5 text-center text-body leading-tight font-semibold no-underline active:scale-98 disabled:pointer-events-none disabled:opacity-60 aria-disabled:pointer-events-none aria-disabled:opacity-60 [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-ink text-paper [--panel:var(--paper)] [--edge:var(--ink)] hover:text-ink",
        outline: "bg-paper text-ink [--panel:var(--ink)] [--edge:var(--control)] hover:text-paper",
        danger: "bg-danger text-paper [--panel:var(--paper)] [--edge:var(--danger)] hover:text-danger",
      },
      size: {
        default: "min-h-13 px-5.5 py-3",
        small: "min-h-11 px-3.5 py-2 text-small",
      },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

type NativeButtonProps = ComponentProps<"button"> & {
  /** For a button that its own press closes for a while: the focus stays on it. */
  focusableWhenDisabled?: boolean;
};

function NativeButton({ disabled = false, focusableWhenDisabled = false, onClick, ...props }: NativeButtonProps) {
  const isClosed = disabled && focusableWhenDisabled;
  return (
    <button
      type="button"
      disabled={disabled && !focusableWhenDisabled}
      aria-disabled={isClosed || undefined}
      // This also keeps a closed submit button from sending its form.
      onClick={isClosed ? (event) => event.preventDefault() : onClick}
      {...props}
    />
  );
}

type ButtonProps = NativeButtonProps & VariantProps<typeof buttonVariants>;

export const Button = ({ className, variant, size, ...props }: ButtonProps) => (
  <NativeButton data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />
);

/** For the smaller choices next to a button: an underlined line that is still as tall as a finger. */
export const TextButton = ({ className, ...props }: NativeButtonProps) => (
  <NativeButton
    data-slot="text-button"
    className={cn(
      "min-h-11 text-left text-small font-medium underline underline-offset-4 active:text-caption disabled:text-caption aria-disabled:text-caption",
      className,
    )}
    {...props}
  />
);
