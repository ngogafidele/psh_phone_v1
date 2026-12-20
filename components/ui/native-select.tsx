import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * A plain `<select>`, styled to match `Input`.
 *
 * The Base UI `Select` is a custom listbox and does not post a value with the
 * form, which these dialogs rely on (`new FormData(form)` straight into a
 * Server Action). A native control submits, validates and behaves correctly on
 * mobile for free, so it is the right tool here — Base UI's version is better
 * kept for rich, non-form menus.
 */
function NativeSelect({
  className,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        // The open list is drawn by the browser from each option's own colours,
        // not the transparent control's: without these, the dark /system theme
        // gives near-white text on the browser's white list.
        "[&_option]:bg-popover [&_option]:text-popover-foreground",
        "h-9 pointer-coarse:h-11 w-full min-w-0 cursor-pointer appearance-none rounded-lg border border-input bg-transparent bg-[length:1rem] bg-[position:right_0.5rem_center] bg-no-repeat py-1 pr-8 pl-2.5 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm",
        "bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2364748b%22 stroke-width=%222%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22><polyline points=%226 9 12 15 18 9%22/></svg>')]",
        className,
      )}
      {...props}
    />
  );
}

export { NativeSelect };
