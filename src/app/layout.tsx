import type { Metadata, Viewport } from "next";
import { DM_Sans, Fraunces } from "next/font/google";
import "./globals.css";
import { BRAND_CONFIG } from "@/config/brand";
import { ToastProvider } from "@/components/ui/ToastRegion";
import { ConsentBanner } from "@/components/ui/ConsentBanner";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: {
    default: `${BRAND_CONFIG.name} — Hyperlocal Community Ordering in ${BRAND_CONFIG.city}`,
    template: `%s | ${BRAND_CONFIG.name}`,
  },
  description: BRAND_CONFIG.tagline,
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#0B3D2E",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${dmSans.variable}`}>
      <body className="min-h-screen flex flex-col antialiased">
        <a
          href="#main-content"
          className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--cc-radius-md)] focus:bg-[var(--cc-green)] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-[#FAF8F3]"
        >
          Skip to main content
        </a>
        <ToastProvider>
          <div className="flex-1 flex flex-col">{children}</div>
          <ConsentBanner />
        </ToastProvider>
      </body>
    </html>
  );
}
