"use client";

import { Phone } from "lucide-react";
import { useState, type MouseEvent } from "react";

import { buttonVariants } from "@/components/ui/button";
import { normaliseRwandanPhone } from "@/lib/messaging/provider";
import { cn } from "@/lib/utils";

/**
 * Calls a student's guardian.
 *
 * On a phone the link dials. On a computer a `tel:` link would hand off to
 * Teams, Skype or an "open with" prompt, so the click is cancelled and the
 * number is shown instead.
 *
 * "Phone" is decided by the primary pointer being a finger — the same
 * `(pointer: coarse)` test as Tailwind's `pointer-coarse:` variant, which the
 * inline variant uses for its styling. It is checked at click time rather than
 * in an effect: the server cannot know the device, and checking on click keeps
 * the server and client markup identical.
 */
const TOUCH_QUERY = "(pointer: coarse)";

function canDial() {
  return window.matchMedia(TOUCH_QUERY).matches;
}

/**
 * Dialled in the local form, 0788123456, rather than +250788123456 — the way
 * the school writes and reads numbers. Anything that is not a recognisable
 * Rwandan number is dialled as entered, minus the formatting.
 */
function telHref(phone: string) {
  const international = normaliseRwandanPhone(phone);
  const local = international ? `0${international.slice("+250".length)}` : null;

  return `tel:${local ?? phone.replace(/[^\d+]/g, "")}`;
}

export function CallGuardianButton({
  phone,
  parentName,
  studentName,
  variant = "icon",
}: {
  phone: string | null;
  /** Parent 1, the only parent the school calls. */
  parentName: string | null;
  studentName: string;
  /**
   * "icon" hides the number behind a phone button, for dense tables.
   * "inline" shows the number as text that dials on a phone.
   * "button" is the profile's full-width "Call Parent 1", shown on touch
   * screens only: a computer cannot dial, and the number is beside it.
   */
  variant?: "icon" | "inline" | "button";
}) {
  const [revealed, setRevealed] = useState(false);

  const trimmed = phone?.trim();

  if (!trimmed) {
    return null;
  }

  const label = `Call ${parentName ?? "Parent 1"} (parent of ${studentName})`;

  if (variant === "button") {
    return (
      <a
        href={telHref(trimmed)}
        aria-label={label}
        className={cn(buttonVariants({ size: "lg" }), "hidden w-full pointer-coarse:inline-flex")}
      >
        <Phone aria-hidden />
        Call Parent 1
      </a>
    );
  }

  if (variant === "inline") {
    return (
      <a
        href={telHref(trimmed)}
        // A title, not an aria-label: the label would replace the number,
        // which is the thing a screen reader user came here to hear.
        title={label}
        onClick={(event: MouseEvent) => {
          // Already visible on a computer; only stop the app hand-off.
          if (!canDial()) {
            event.preventDefault();
          }
        }}
        className="cursor-text rounded outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:cursor-pointer pointer-coarse:text-primary pointer-coarse:underline"
      >
        {trimmed}
      </a>
    );
  }

  if (revealed) {
    return (
      <span
        className="px-1 font-mono text-xs whitespace-nowrap select-all"
        aria-live="polite"
      >
        {trimmed}
      </span>
    );
  }

  return (
    <a
      href={telHref(trimmed)}
      aria-label={label}
      title={label}
      onClick={(event: MouseEvent) => {
        if (!canDial()) {
          event.preventDefault();
          setRevealed(true);
        }
      }}
      className="flex size-8 items-center justify-center rounded-md text-primary transition-colors outline-none hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
    >
      <Phone className="size-4" aria-hidden />
    </a>
  );
}
