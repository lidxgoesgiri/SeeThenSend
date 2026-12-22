"use client";

import { useId } from "react";
import type { Schema } from "@/lib/api/client";

type ColourChoiceProps = {
  options: Schema<"ShopperOption">[];
  orderedId: string;
  chosenId: string;
  onChoose: (variantId: string) => void;
};

export function ColourChoice({ options, orderedId, chosenId, onChoose }: ColourChoiceProps) {
  const name = useId();
  return (
    <fieldset data-slot="colours" className="flex gap-2.5">
      <legend className="sr-only">Colour</legend>
      {options.map(({ variant_id, color_name, color_hex }) => (
        <label
          key={variant_id}
          className="relative flex min-h-12 flex-1 items-center gap-2.5 bg-paper px-2.5 py-2 text-small leading-tight font-semibold inset-ring inset-ring-control outline-offset-3 outline-ink has-checked:inset-ring-2 has-checked:inset-ring-ink has-focus-visible:outline-2"
        >
          <input
            type="radio"
            name={name}
            value={variant_id}
            checked={variant_id === chosenId}
            onChange={() => onChoose(variant_id)}
            className="absolute inset-0 size-full scroll-mb-40 cursor-pointer opacity-0"
          />
          <span className="size-7 shrink-0 border border-ink" style={{ background: color_hex }} />
          <span>
            {color_name}
            {variant_id === orderedId && chosenId !== orderedId && " (ordered)"}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
