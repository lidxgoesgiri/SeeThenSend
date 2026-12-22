import { useEffect } from "react";

/**
 * Lets everything marked with `data-enter` come in once, when it is scrolled into view. What is on the screen already
 * stays as it is, and without JavaScript nothing is ever hidden. The moves themselves are in styles/motion.css.
 */
export function useEnter() {
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue;
          target.setAttribute("data-enter", "in");
          seen.unobserve(target);
          // Left on, the move would play again whenever its animation is switched off and on.
          void Promise.allSettled(target.getAnimations().map(({ finished }) => finished)).then(() =>
            target.removeAttribute("data-enter"),
          );
        }
      },
      { rootMargin: "0px 0px -12%" },
    );
    for (const element of document.querySelectorAll("[data-enter]")) {
      if (element.getBoundingClientRect().top < innerHeight * 0.88) continue;
      element.setAttribute("data-enter", "waiting");
      seen.observe(element);
    }
    return () => seen.disconnect();
  }, []);
}
