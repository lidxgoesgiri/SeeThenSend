"use client";

import { useId } from "react";
import { Choice } from "@/components/ui/choice";
import type { Schema } from "@/lib/api/client";
import { cn } from "@/lib/utils";

type ColourChoiceProps = {
  options: Pick<Schema<"ShopperOption">, "variant_id" | "color_name" | "color_hex">[];
  chosenId: string;
  /** The colour that was ordered, when there is an order. */
  orderedId?: string;
  onChoose: (variantId: string) => void;
  className?: string;
};

export function ColourChoice({ options, chosenId, orderedId = chosenId, onChoose, className }: ColourChoiceProps) {
  const name = useId();
  return (
    <fieldset data-slot="colours" className={cn("flex gap-2.5", className)}>
      <legend className="sr-only">Colour</legend>
      {options.map(({ variant_id, color_name, color_hex }) => (
        <Choice
          key={variant_id}
          name={name}
          value={variant_id}
          checked={variant_id === chosenId}
          onChange={() => onChoose(variant_id)}
          className="flex-1"
        >
          <span className="size-7 shrink-0 border border-ink" style={{ background: color_hex }} />
          <span>
            {color_name}
            {variant_id === orderedId && chosenId !== orderedId && " (ordered)"}
          </span>
        </Choice>
      ))}
    </fieldset>
  );
}
