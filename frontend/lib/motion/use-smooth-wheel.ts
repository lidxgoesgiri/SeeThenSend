import { useEffect } from "react";
import { motionIsOn } from "./play";

/** How much of the way is left after a second: e to the power of minus this. From the 8B template. */
const DAMPING = 5.3;
const PART_OF_A_NOTCH = 0.95;

/** Not in every browser's types, but in every browser. A notch of a wheel is 120; a touchpad sends anything else. */
const isWheel = (event: WheelEvent) => {
  const { wheelDeltaY = 0 } = event as WheelEvent & { wheelDeltaY?: number };
  return wheelDeltaY !== 0 && wheelDeltaY % 120 === 0;
};

/** The page glides after the wheel of a mouse. Touch, touchpads and keys scroll the way they always do. */
export function useSmoothWheel() {
  useEffect(() => {
    if (!matchMedia("(pointer: fine)").matches) return;
    let target = 0;
    let at = 0;
    let last = 0;
    let frame = 0;

    function glide(now: number) {
      // A key, the scroll bar or a link moved the page in the meantime, and that counts.
      if (Math.abs(scrollY - at) > 2) {
        frame = 0;
        return;
      }
      // The clock of a frame starts before the wheel was turned in it, so the first step can be shorter than nothing.
      const passed = Math.min(50, Math.max(0, now - last)) / 1000;
      at += (target - at) * (1 - Math.exp(-DAMPING * passed));
      last = now;
      if (Math.abs(target - at) < 0.5) at = target;
      scrollTo({ top: at, behavior: "instant" });
      frame = at === target ? 0 : requestAnimationFrame(glide);
    }

    function onWheel(event: WheelEvent) {
      const isSideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (event.ctrlKey || isSideways || !isWheel(event) || !motionIsOn()) return;
      event.preventDefault();
      if (!frame) {
        target = at = scrollY;
        last = performance.now();
        frame = requestAnimationFrame(glide);
      }
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : 1;
      const end = document.documentElement.scrollHeight - innerHeight;
      target = Math.max(0, Math.min(end, target + event.deltaY * unit * PART_OF_A_NOTCH));
    }

    addEventListener("wheel", onWheel, { passive: false });
    return () => {
      removeEventListener("wheel", onWheel);
      cancelAnimationFrame(frame);
    };
  }, []);
}
