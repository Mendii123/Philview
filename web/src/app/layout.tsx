import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Sans_Condensed, IBM_Plex_Mono } from "next/font/google";
import Script from "next/script";
import { Toaster } from "@/components/ui/sonner";
import { SESSION_HINT_SCRIPT } from "@/lib/sessionHint";
import "./globals.css";

/**
 * IBM Plex, three cuts. Replaced Fraunces + Space Grotesk on 2026-09-14.
 *
 * **Fraunces is on the standard list of AI-default display faces**, which was precisely the problem
 * being solved: the site read as generated rather than designed, and the typeface was a real part of
 * why. Plex is one superfamily drawn for technical documents, so the three cuts share metrics and
 * proportions instead of being a pairing that has to be negotiated.
 *
 * **The mono is not decoration.** Malolos Heights is sold by block, lot, area and peso rate, and
 * every one of those is a figure a buyer compares against another figure. Plex Mono is tabular, so
 * columns of them line up the way they do on an actual subdivision plan — which is the whole
 * premise of the design direction. Set any number a person reads as data with the `figure` utility
 * (globals.css), which adds tabular numerals and tracking — not a bare `font-mono`.
 */
const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
});

const plexCondensed = IBM_Plex_Sans_Condensed({
  variable: "--font-plex-condensed",
  subsets: ["latin"],
  weight: ["600", "700"],
  style: ["normal", "italic"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Philview | Philstar Marketing & Development",
  description:
    "House designs and estate lots at Malolos Heights, Bulacan by Philstar Marketing & Development Inc. — see a home at true scale in augmented reality and furnish it on your Android phone.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // `suppressHydrationWarning` because the script below sets `data-session-hint` and `.dark` on
    // this element before React hydrates it. It reaches this element's own attributes only, never
    // its children, so it cannot mask a real hydration mismatch anywhere in the page.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Q74. Must stay inline, blocking and first: it has to run before the body is parsed or a
            signed-in visitor sees a frame of the signed-out page. What it reads, why, and its CSP
            standing are in src/lib/sessionHint.ts. */}
        <script dangerouslySetInnerHTML={{ __html: SESSION_HINT_SCRIPT }} />
      </head>
      <body
        className={`${plexSans.variable} ${plexCondensed.variable} ${plexMono.variable} antialiased`}
      >
        <Script
          type="module"
          src="https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js"
          strategy="lazyOnload"
        />
        <Toaster />
        {children}
      </body>
    </html>
  );
}
