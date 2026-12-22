import { useCallback, useState } from "react";

/** What a value was before it changed on screen, until it is forgotten. A page that opens has no before. */
export function useBefore<Value>(
  value: Value,
  isSame: (a: Value, b: Value) => boolean,
): [before: Value | null, forget: () => void] {
  const [shown, setShown] = useState<{ value: Value; before: Value | null }>({ value, before: null });
  if (!isSame(shown.value, value)) setShown({ value, before: shown.value });
  const forget = useCallback(() => setShown((current) => ({ ...current, before: null })), []);
  return [shown.before, forget];
}
