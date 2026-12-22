/** Some scenes are longer while they move. Whatever is being read stays where it is on the screen. */
export function keepPlace(change: () => void) {
  const read = nearestToTheMiddle();
  const before = read?.getBoundingClientRect().top ?? 0;
  change();
  if (read) scrollBy({ top: read.getBoundingClientRect().top - before, behavior: "instant" });
}

function nearestToTheMiddle(): Element | undefined {
  const middle = innerHeight / 2;
  let nearest: Element | undefined;
  let least = Infinity;
  for (const element of document.querySelectorAll("main :is(h1, h2, h3, p, li, summary, img)")) {
    const { top, bottom, height } = element.getBoundingClientRect();
    if (height === 0 || bottom < 0 || top > innerHeight) continue;
    // Something pinned says little about the place: only when there is nothing else.
    const away = Math.max(top - middle, middle - bottom, 0) + (isPinned(element) ? innerHeight : 0);
    if (away > least) continue;
    nearest = element;
    least = away;
  }
  return nearest;
}

function isPinned(element: Element | null): boolean {
  return element !== null && (getComputedStyle(element).position === "sticky" || isPinned(element.parentElement));
}
