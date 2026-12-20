import { toast as sonner } from "sonner";

type Toast = typeof sonner;

/**
 * The app's toast: sonner's, except that an error stays on screen until the
 * person dismisses it. A message saying something failed, and what to do next,
 * must not vanish after four seconds (MASTER §6.9). Success and info keep
 * sonner's short default.
 */
const error: Toast["error"] = (message, data) =>
  sonner.error(message, { duration: Number.POSITIVE_INFINITY, ...data });

export const toast: Toast = Object.assign(
  (...args: Parameters<Toast>) => sonner(...args),
  sonner,
  { error },
);
