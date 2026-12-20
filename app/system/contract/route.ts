import { readFile } from "node:fs/promises";
import path from "node:path";

import { getSystemMonitor } from "@/lib/authz";

/**
 * The blank Service Agreement that monitors hand to a school before it
 * is set up. A fixed, fillable PDF kept in `documents/`, where
 * `service-agreement.py` regenerates it; `next.config.ts` traces it into the
 * build so it ships with this route.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONTRACT_FILENAME = "Prime-School-Hub-Service-Agreement.pdf";

export async function GET() {
  // A Route Handler is not covered by the /system layout's guard.
  if (!(await getSystemMonitor())) {
    return new Response("Not found", { status: 404 });
  }

  const pdf = await readFile(
    path.join(process.cwd(), "documents", CONTRACT_FILENAME),
  );

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `attachment; filename="${CONTRACT_FILENAME}"`,
      // Regenerated when the wording changes; never serve an old version.
      "Cache-Control": "no-store",
    },
  });
}
