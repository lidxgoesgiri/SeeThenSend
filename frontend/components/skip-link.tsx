"use client";

/** Moves the focus without touching the address, because on the shopper's page the order's key stands behind the `#`. */
export function SkipLink() {
  return (
    <a
      href="#main"
      onClick={(event) => {
        event.preventDefault();
        const main = document.getElementById("main");
        if (!main) return;
        main.tabIndex = -1;
        main.focus();
      }}
      className="fixed top-2 left-2 z-50 -translate-y-20 bg-ink px-4 py-3 font-semibold text-paper focus:translate-y-0"
    >
      Skip to the content
    </a>
  );
}
