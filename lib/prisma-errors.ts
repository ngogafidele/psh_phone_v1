// Relative, so the verify scripts can load modules that use this under plain node.
import { Prisma } from "./generated/prisma/client.ts";

/**
 * True for a unique-constraint violation (P2002), and when `index` is given,
 * only one that broke an index whose name contains it.
 *
 * Under the pg driver adapter `meta.target` is absent and the index is
 * reported at `meta.driverAdapterError.cause.constraint.index` instead (see
 * context/gotchas.md), so both places are read. With neither present it
 * answers true: better a slightly wrong field message than a raw error.
 */
export function isUniqueViolation(error: unknown, index?: string) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }

  if (!index) {
    return true;
  }

  const meta = error.meta as
    | {
        target?: unknown;
        driverAdapterError?: { cause?: { constraint?: { index?: unknown } } };
      }
    | undefined;
  const target = meta?.target ?? meta?.driverAdapterError?.cause?.constraint?.index;

  return typeof target === "string"
    ? target.includes(index)
    : Array.isArray(target)
      ? target.some((entry) => String(entry).includes(index))
      : true;
}
