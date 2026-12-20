"use client";

import { usePathname } from "next/navigation";

import { Toaster } from "@/components/ui/sonner";

/**
 * The one toaster for the app. Pinned to the page's theme rather than the OS
 * preference: the System Monitor's pages are dark, every school page is light.
 *
 * Bottom of the screen: on a phone sonner draws it full width there, clear of
 * the header and the search. Colours come from the app's tokens (sonner.tsx),
 * not sonner's own palette. Errors stay until dismissed (lib/toast.ts), so
 * every toast gets a close button.
 */
export function AppToaster() {
  const pathname = usePathname();
  const dark = pathname === "/system" || pathname.startsWith("/system/");

  return <Toaster theme={dark ? "dark" : "light"} position="bottom-right" closeButton />;
}
