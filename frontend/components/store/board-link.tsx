"use client";

import type { ComponentProps, MouseEvent } from "react";

type BoardLinkProps = ComponentProps<"a"> & { href: string };

/** The board reads its address in the browser, so an order or a tab opens at once, without asking the server. */
export const BoardLink = ({ href, ...props }: BoardLinkProps) => (
  <a href={href} onClick={(event) => open(event, href)} {...props} />
);

function open(event: MouseEvent, href: string) {
  // Those who want a new tab or window get one.
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (href !== location.pathname + location.search) history.pushState(null, "", href);
}
