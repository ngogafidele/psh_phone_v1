import type { MetadataRoute } from "next";

import { APP_NAME } from "@/lib/constants";

/**
 * The web app manifest, served at /manifest.webmanifest. It makes the site
 * installable on phones and computers: opened from the home screen it runs
 * full screen, in the product's colours, like an app.
 *
 * The colours are the design tokens `--primary` and `--background`
 * (app/globals.css). The icons are drawn from app/icon.svg; the maskable one
 * keeps the book inside the safe zone so Android can crop it to any shape.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: APP_NAME,
    short_name: "School Hub",
    description:
      "Students, discipline, permissions to leave, parent messages and studies for your school.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f8fafc",
    theme_color: "#2563eb",
    lang: "en",
    categories: ["education", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
