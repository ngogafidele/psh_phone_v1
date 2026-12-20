import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { Suspense } from "react";

import { AppToaster } from "@/components/layout/app-toaster";
import { NavigationProgress } from "@/components/layout/navigation-progress";
import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";
import { APP_NAME, COMPANY_NAME } from "@/lib/constants";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: APP_NAME,
    template: `%s · ${APP_NAME}`,
  },
  description:
    "Monitor multiple schools and manage students, classes and discipline within each one.",
  applicationName: APP_NAME,
  authors: [{ name: COMPANY_NAME }],
  publisher: COMPANY_NAME,
  // Opened from an iPhone's home screen: full screen, under the product's name.
  appleWebApp: {
    capable: true,
    title: APP_NAME,
    statusBarStyle: "default",
  },
};

/**
 * The browser bar takes the product's blue on phones, and the page may run
 * under a notch (the layout already keeps its content inside the safe area).
 */
export const viewport: Viewport = {
  themeColor: "#2563eb",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background">
        {/* First stop for keyboard users: jump past the header and navigation. */}
        <a
          href="#main"
          className="sr-only rounded-lg bg-primary px-4 py-3 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100]"
        >
          Skip to main content
        </a>
        {/* Reads the URL, so it needs its own Suspense boundary to keep static pages static. */}
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        {children}
        <AppToaster />
        {/* The installable web app: offline page, cached app files, install prompt. */}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
