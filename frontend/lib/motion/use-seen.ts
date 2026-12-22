import { useEffect, useState, type RefObject } from "react";

/** True from the moment something has been scrolled well into view. It never goes back. */
export function useSeen(ref: RefObject<Element | null>): boolean {
  const [isSeen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
        setSeen(true);
        seen.disconnect();
      },
      { rootMargin: "0px 0px -20%" },
    );
    seen.observe(ref.current);
    return () => seen.disconnect();
  }, [ref]);
  return isSeen;
}
