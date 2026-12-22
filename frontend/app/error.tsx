"use client";

import { Button } from "@/components/ui/button";

type ErrorPageProps = { error: unknown; retry: () => void };

export default function ErrorPage({ retry }: ErrorPageProps) {
  return (
    <main id="main" className="grid min-h-svh content-center justify-items-start gap-6 px-(--page)">
      <h1 className="text-section">This page broke. Try again.</h1>
      <Button onClick={retry}>Try again</Button>
    </main>
  );
}
