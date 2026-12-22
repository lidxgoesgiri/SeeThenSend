import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import { MotionRoot } from "@/components/motion/motion-root";
import { MOTION_SCRIPT } from "@/lib/motion/preference";
import "./globals.css";

// The rupee sign is in latin-ext; without it every price would be drawn twice.
const schibsted = Schibsted_Grotesk({ subsets: ["latin", "latin-ext"], variable: "--font-schibsted" });

export const metadata: Metadata = {
  title: { default: "SeeThenSend: see it on you, then we send it", template: "%s · SeeThenSend" },
  description:
    "Cash-on-delivery parcels wait until the shopper has seen the garment being worn and has answered: send it, change the colour or cancel.",
};

export const viewport: Viewport = { themeColor: "#f4f4f4" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script below sets data-motion before React starts, so React must not object to it.
    <html lang="en-IN" className={schibsted.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_SCRIPT }} />
      </head>
      <body>
        <a
          href="#main"
          className="fixed top-2 left-2 z-50 -translate-y-20 bg-ink px-4 py-3 font-semibold text-paper focus:translate-y-0"
        >
          Skip to the content
        </a>
        <MotionRoot />
        {children}
        {process.env.NEXT_PUBLIC_API_MODE === "fixtures" && (
          <p className="pointer-events-none fixed bottom-2 left-2 z-50 border border-ink bg-paper px-2 py-1 text-label">
            Sample data
          </p>
        )}
      </body>
    </html>
  );
}
