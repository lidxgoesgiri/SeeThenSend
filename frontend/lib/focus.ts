/**
 * Give this as `ref`, together with `tabIndex={-1}`, to what replaces a button that was just pressed. Otherwise the
 * focus would fall back to the top of the page.
 */
export const takeFocus = (node: HTMLElement | null) => node?.focus();
