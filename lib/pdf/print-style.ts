/**
 * How every PDF here is inked, chosen for paper rather than screen.
 *
 * Schools print these on ordinary office printers, often low on toner, and
 * photocopy them. Mid-greys and small type that read well on a monitor come
 * out faint or broken there, so: body text is black, secondary text a dark
 * grey that still prints solid, nothing smaller than MIN_PRINT_SIZE, and
 * lines dark enough to survive a copy.
 */

export const PRINT_INK = "#000000";

/** Labels, captions, footers: set apart from the body, still solid on paper. */
export const PRINT_SECONDARY = "#374151";

/** Rules and signature lines. */
export const PRINT_RULE = "#4b5563";

/** Zebra bands behind table rows: visible when printed, text still clear. */
export const PRINT_BAND = "#e5e7eb";

/** A warning in the document itself (e.g. a truncated export). */
export const PRINT_WARNING = "#92400e";

/** The smallest type any PDF uses, in points. */
export const MIN_PRINT_SIZE = 9;
