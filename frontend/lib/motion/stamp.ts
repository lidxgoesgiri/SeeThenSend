import { play } from "./play";

const FALL = [
  { transform: "scale(2.3) rotate(-28deg)", opacity: 0 },
  { opacity: 1, offset: 0.55 },
  { transform: "none", opacity: 1 },
];
const GIVE_WAY = [{ transform: "none" }, { transform: "scale(0.985)", offset: 0.35 }, { transform: "none" }];

/** The stamp comes down, and the paper it lands on gives way. */
export function dropStamp(mark: Element | null, paper: Element | null, delay = 0) {
  void play(mark, FALL, { duration: 360, delay, curve: "slam" });
  void play(paper, GIVE_WAY, { duration: 140, delay: delay + 350 });
}
