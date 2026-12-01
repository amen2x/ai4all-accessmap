import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next } from "next/font/google";

import { FooterGate } from "@/components/footer-gate";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

import "./globals.css";

const sans = Atkinson_Hyperlegible_Next({
  variable: "--font-atkinson",
  subsets: ["latin"],
  display: "swap",
  // next/font has no metrics for Atkinson, so it cannot size a fallback face.
  adjustFontFallback: false,
});

const mono = Atkinson_Hyperlegible_Mono({
  variable: "--font-atkinson-mono",
  subsets: ["latin"],
  display: "swap",
  // next/font has no metrics for Atkinson, so it cannot size a fallback face.
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: {
    default: "AccessMap — sidewalk accessibility data, examined honestly",
    template: "%s · AccessMap",
  },
  description:
    "Explore 72,224 measured sidewalk segments in Amsterdam and 6,425 crowd-labelled US addresses. Transparent accessibility criteria, reproducible evaluation, and clear limits.",
  applicationName: "AccessMap",
};

export const viewport: Viewport = {
  themeColor: "#0b4f57",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-ink px-4 py-2 font-bold text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
          {children}
        </main>
        <FooterGate>
          <SiteFooter />
        </FooterGate>
      </body>
    </html>
  );
}
