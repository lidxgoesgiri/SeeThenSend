/**
 * Give this as `ref`, together with `tabIndex={-1}`, to what replaces a button that was just pressed. Otherwise the
 * focus would fall back to the top of the page.
 */
export const takeFocus = (node: HTMLElement | null) => node?.focus();

/** For when the whole page changed, and for those who skip what stands above it. */
export function focusMain() {
  const main = document.getElementById("main");
  if (!main) return;
  main.tabIndex = -1;
  main.focus();
}
