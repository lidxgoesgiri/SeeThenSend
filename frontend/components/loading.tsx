"use client";

import { useEffect, useState, type ReactNode } from "react";

type LoadingProps = {
  /** What is on its way, for those who cannot see the empty shapes. */
  label: string;
  /** Empty shapes in the places of what is coming. */
  children: ReactNode;
};

/** After three seconds it says why this takes so long. */
export function Loading({ label, children }: LoadingProps) {
  const [isSlow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="relative">
      <div aria-hidden>{children}</div>
      <p role="status" className={isSlow ? "absolute inset-x-4 top-24 bg-paper px-4 py-3 text-center" : "sr-only"}>
        {isSlow ? "Waking up the demo. This can take 15 seconds." : label}
      </p>
    </div>
  );
}
