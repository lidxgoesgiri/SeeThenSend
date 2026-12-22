import { keepPlace } from "./keep-place";

const KEY = "sts-motion";
const listeners = new Set<() => void>();

/** Runs in the head, before anything is drawn. Without JavaScript the page stays complete and still. */
export const MOTION_SCRIPT = `(function(){var m="on";try{if(localStorage.getItem("${KEY}")==="off")m="off"}catch(e){}document.documentElement.dataset.motion=m})()`;

export const isMotionChosen = () => document.documentElement.dataset.motion !== "off";

export function applyMotion() {
  let choice: string | null = null;
  try {
    choice = localStorage.getItem(KEY);
  } catch {
    // Storage is blocked: the choice on the page is all there is.
    choice = document.documentElement.dataset.motion ?? null;
  }
  document.documentElement.dataset.motion = choice === "off" ? "off" : "on";
}

export function chooseMotion(on: boolean) {
  keepPlace(() => {
    document.documentElement.dataset.motion = on ? "on" : "off";
  });
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // The choice then holds until the page is reloaded.
  }
  if (!on) document.getAnimations().forEach(finish);
  listeners.forEach((listener) => listener());
}

function finish(animation: Animation) {
  try {
    animation.finish();
  } catch {
    // An endless one cannot be finished; its styles are switched off with data-motion.
  }
}

export function onMotionChoice(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
