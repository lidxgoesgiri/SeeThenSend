import { cn } from "@/lib/utils";

type BrandProps = { className?: string };

export const Brand = ({ className }: BrandProps) => (
  <p className={cn("flex items-center gap-2.5 text-[1.375rem] font-extrabold tracking-[-0.03em]", className)}>
    <span className="size-6 border-2 border-dashed border-hold" />
    SeeThenSend
  </p>
);
