const running = new WeakMap<Element, Animation>();

/** The curves in styles/tokens.css, and an even pace. */
type Curve = "out" | "rise" | "fold" | "turn" | "slam" | "linear";
type Timing = { duration: number; delay?: number; curve?: Curve };

/** The visitor's switch. A device that asks for less motion always wins over it. */
export const motionIsOn = () =>
  document.documentElement.dataset.motion === "on" && !matchMedia("(prefers-reduced-motion: reduce)").matches;

export const curve = (name: Curve) =>
  name === "linear" ? name : getComputedStyle(document.documentElement).getPropertyValue(`--${name}`);

/**
 * Plays one move, once. Write the final state to the page first: when motion is off, or the browser refuses, nothing
 * moves and the screen is already right. Resolves to false only when a newer move on the same element took over, so
 * whoever cleans up afterwards knows it is not their turn.
 */
export async function play(element: Element | null, frames: Keyframe[], timing: Timing): Promise<boolean> {
  if (!element || !motionIsOn()) return true;
  running.get(element)?.cancel();
  let animation: Animation;
  try {
    const { duration, delay = 0 } = timing;
    animation = element.animate(frames, { duration, delay, easing: curve(timing.curve ?? "out"), fill: "backwards" });
  } catch {
    return true;
  }
  running.set(element, animation);
  try {
    await animation.finished;
    return true;
  } catch {
    return running.get(element) === animation;
  }
}
