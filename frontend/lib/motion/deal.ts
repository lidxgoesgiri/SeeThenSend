import { curve, play } from "./play";

const DEALT = "sts-dealt";

/** True once in every browser session. */
export function isFirstDeal(): boolean {
  try {
    const isFirst = sessionStorage.getItem(DEALT) === null;
    sessionStorage.setItem(DEALT, "yes");
    return isFirst;
  } catch {
    // Where nothing can be remembered, every visit would be the first.
    return false;
  }
}

/** The cards come as one hand, which spreads, rests for a moment and then lays every card in its place. */
export function deal(cards: Element[]) {
  const places = cards.map((card) => card.getBoundingClientRect());
  const [left, right] = [Math.min(...places.map((place) => place.left)), Math.max(...places.map((place) => place.right))];
  const [top, bottom] = [Math.min(...places.map((place) => place.top)), Math.max(...places.map((place) => place.bottom))];
  const spread = innerWidth < 768 ? 7 : 12;
  cards.forEach((card, i) => {
    const place = places[i];
    if (!place) return;
    const x = (left + right) / 2 - (place.left + place.right) / 2;
    const y = top + Math.min((bottom - top) / 2, place.height * 0.55) - (place.top + place.bottom) / 2;
    const turn = i - (cards.length - 1) / 2;
    const inHand = (degrees: number) => ({ translate: `${x}px ${y}px`, rotate: `${turn * degrees}deg` });
    const frames = [
      { ...inHand(1.2), easing: "cubic-bezier(0.3333, 1, 0.6667, 1)" },
      { ...inHand(spread), offset: 0.42 },
      { ...inHand(spread), offset: 0.52, easing: curve("turn") },
      { translate: "0px 0px", rotate: "0deg" },
    ];
    void play(card, frames, { duration: 1100, curve: "linear" });
  });
}
