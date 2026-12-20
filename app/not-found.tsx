import { SearchX } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { APP_NAME } from "@/lib/constants";

/**
 * Every notFound() lands here, including a school or record the person may not
 * open. It still answers 404 and says nothing about whether the thing exists:
 * the same words for "missing" and "not yours" (CLAUDE.md, School Isolation).
 */
export default function NotFound() {
  return (
    <main id="main" tabIndex={-1} className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm space-y-4 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
          <SearchX className="size-6" aria-hidden />
        </span>
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">Page not found</h1>
          <p className="text-sm text-muted-foreground">
            This page does not exist, or it is not available to your account.
          </p>
        </div>
        <Link href="/" className={buttonVariants({ className: "w-full sm:w-auto" })}>
          Go to {APP_NAME}
        </Link>
      </div>
    </main>
  );
}
