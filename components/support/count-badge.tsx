/** The small count on a header button. The button's own label says it in words. */
export function CountBadge({ count }: { count: number }) {
  if (count === 0) return null;

  return (
    <span
      aria-hidden
      className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-danger-strong px-1 text-[0.6875rem] font-semibold text-danger-foreground tabular-nums"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
