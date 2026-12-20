import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { Suspense } from "react";

import { AppToaster } from "@/components/layout/app-toaster";
import { NavigationProgress } from "@/components/layout/navigation-progress";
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
      </body>
    </html>
  );
}
