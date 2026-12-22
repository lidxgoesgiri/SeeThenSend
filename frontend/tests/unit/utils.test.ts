import { expect, test } from "vitest";
import { cn } from "@/lib/utils";

test("a size from our type scale and a colour can stand together", () => {
  expect(cn("text-small text-caption")).toBe("text-small text-caption");
});

test("the last size wins, and so does the last colour", () => {
  expect(cn("text-small text-caption", "text-body", "text-ink")).toBe("text-body text-ink");
});
