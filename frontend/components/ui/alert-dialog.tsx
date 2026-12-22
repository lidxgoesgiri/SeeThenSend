"use client";

/* From shadcn/ui (MIT, see THIRD_PARTY_NOTICES.md): only the parts used here, on our own tokens. */
import { AlertDialog as Primitive } from "@base-ui/react/alert-dialog";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export const AlertDialog = Primitive.Root;
export const AlertDialogTrigger = Primitive.Trigger;

type ContentProps = Primitive.Popup.Props & Pick<Primitive.Portal.Props, "container">;

export function AlertDialogContent({ className, container, ...props }: ContentProps) {
  return (
    <Primitive.Portal container={container}>
      <Primitive.Backdrop className="fixed inset-0 z-50 bg-ink/40 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
      <Primitive.Popup
        data-slot="alert-dialog"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-96 -translate-1/2 gap-4 bg-paper p-5 shadow-[0_12px_40px_rgb(12_12_12/0.25)] transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0",
          className,
        )}
        {...props}
      />
    </Primitive.Portal>
  );
}

export const AlertDialogTitle = ({ className, ...props }: Primitive.Title.Props) => (
  <Primitive.Title className={cn("text-screen", className)} {...props} />
);

export const AlertDialogDescription = (props: Primitive.Description.Props) => <Primitive.Description {...props} />;

export const AlertDialogCancel = (props: Primitive.Close.Props) => (
  <Primitive.Close render={<Button variant="outline" />} {...props} />
);
