import { useEffect, useState } from "react";

/** True once the page is scrolled down, and until it is scrolled up again. A few pixels do not count. */
export function useScrolledAway(): boolean {
  const [isAway, setAway] = useState(false);
  useEffect(() => {
    let last = scrollY;
    let travel = 0;
    function onScroll() {
      const moved = scrollY - last;
      last = scrollY;
      travel = moved * travel > 0 ? travel + moved : moved;
      if (scrollY <= 0) setAway(false);
      else if (Math.abs(travel) > 6) setAway(travel > 0);
    }
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);
  return isAway;
}
