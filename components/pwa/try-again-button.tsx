"use client";

import { buttonVariants } from "@/components/ui/button";

/** Reloads the page the person was trying to open (the offline page keeps its address). */
export function TryAgainButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className={buttonVariants({ className: "w-full sm:w-auto" })}
      style={{ minHeight: 44, padding: "0 20px", borderRadius: 8, background: "#2563eb", color: "#ffffff", border: 0, fontSize: 14, fontWeight: 500 }}
    >
      Try again
    </button>
  );
}
