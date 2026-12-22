"use client";

import { useEffect, useState, type ReactNode } from "react";

type WaitNoteProps = {
  /** What is on its way, for those who cannot see the empty shapes. */
  label: string;
  /** How the note looks, once there is one to see. */
  className: string;
};

/** After three seconds it says why this takes so long. */
export function WaitNote({ label, className }: WaitNoteProps) {
  const [isSlow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <p role="status" className={isSlow ? className : "sr-only"}>
      {isSlow ? "Waking up the demo. This can take 15 seconds." : label}
    </p>
  );
}

type LoadingProps = {
  label: string;
  /** Empty shapes in the places of what is coming. */
  children: ReactNode;
};

/** A screen that is still empty. The note about the wait stands in the middle of it. */
export const Loading = ({ label, children }: LoadingProps) => (
  <div className="relative">
    <div aria-hidden>{children}</div>
    <WaitNote label={label} className="absolute inset-x-4 top-24 bg-paper px-4 py-3 text-center" />
  </div>
);
