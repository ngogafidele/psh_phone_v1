import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * PDFKit reads its standard-font metrics (.afm files) from its own package
   * directory at runtime. Bundled, those data files are left behind and the
   * first `font("Helvetica")` call dies on ENOENT. Keeping it external means it
   * is required from node_modules at runtime, alongside its fonts.
   *
   * ExcelJS is kept external for a similar reason: it is a large CommonJS
   * package built on Node streams and zip libraries, and gains nothing from
   * being bundled into every route that exports a spreadsheet.
   */
  serverExternalPackages: ["pdfkit", "exceljs"],

  /**
   * The service worker (public/sw.js) must never be cached by the browser or a
   * proxy, or a fixed version could take days to reach phones. It controls the
   * whole site, so its scope is "/".
   */
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },

  /**
   * The contract download reads a file from `documents/` at runtime. Listed so
   * a standalone or serverless build carries it, not only a checkout.
   */
  outputFileTracingIncludes: {
    "/system/contract": ["./documents/Prime-School-Hub-Service-Agreement.pdf"],
    // Report cards print Rwanda's emblem, read from public/ at runtime.
    "/schools/[schoolId]/studies/classes/[classId]/report-cards": ["./public/images/Rwanda.png"],
  },

  experimental: {
    serverActions: {
      /**
       * The student import posts an .xlsx to a Server Action. Files are capped
       * at 2 MB (MAX_IMPORT_BYTES in lib/excel/read.ts); the default 1 MB
       * limit would refuse them before that check could say why, and the
       * extra headroom covers multipart overhead.
       */
      bodySizeLimit: "3mb",
    },
  },
};

/**
 * Sentry's build step. With SENTRY_AUTH_TOKEN set (on the servers only), the
 * browser source maps are uploaded so errors show the source, then deleted so
 * they are not served. Without it, nothing is uploaded and the build is as
 * before. Whether Sentry runs at all is NEXT_PUBLIC_SENTRY_DSN's decision
 * (sentry.server.config.ts, instrumentation-client.ts).
 */
const sentryUpload = Boolean(process.env.SENTRY_AUTH_TOKEN);

export default withSentryConfig(nextConfig, {
  org: "ngoga-o1",
  project: "prime-school-hub",
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: { disable: !sentryUpload },
  widenClientFileUpload: true,
  telemetry: false,
  silent: !process.env.CI,
});
