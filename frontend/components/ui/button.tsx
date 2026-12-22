import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** For a link that should look like a button, put these classes on the link itself. */
export const buttonVariants = cva(
  "folds inline-flex items-center justify-center gap-2.5 text-center text-body leading-tight font-semibold no-underline active:scale-98 disabled:pointer-events-none data-disabled:pointer-events-none data-disabled:opacity-60 [&_svg]:size-5 [&_svg]:shrink-0",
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

type ButtonProps = ButtonPrimitive.Props & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={(state) =>
        cn(buttonVariants({ variant, size }), typeof className === "function" ? className(state) : className)
      }
      {...props}
    />
  );
}
