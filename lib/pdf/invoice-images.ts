import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import type { InvoiceImages } from "@/lib/pdf/invoice";

/**
 * The invoice's logo, signature and stamp (2026-12-02), as PNGs prepared by
 * scripts/invoice-images.mjs into public/images/invoice. Read once per server
 * process and kept; a file that cannot be read is left off the invoice rather
 * than failing it.
 */

let cached: Promise<InvoiceImages> | null = null;

const read = (name: string) =>
  readFile(path.join(process.cwd(), "public", "images", "invoice", name)).catch(() => null);

export function loadInvoiceImages(): Promise<InvoiceImages> {
  cached ??= Promise.all([read("logo.png"), read("signature.png"), read("stamp.png")]).then(
    ([logo, signature, stamp]) => ({ logo, signature, stamp }),
  );
  return cached;
}
