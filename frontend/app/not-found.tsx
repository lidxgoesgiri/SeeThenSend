import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main id="main" className="grid min-h-svh content-center justify-items-start gap-5 px-(--page)">
      <Brand />
      <h1 className="text-section">Nothing here.</h1>
      <Link href="/" className={buttonVariants()}>
        Go to the start
      </Link>
    </main>
  );
}
