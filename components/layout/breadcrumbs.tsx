import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

export type Crumb = {
  label: string;
  /** Omit on the final crumb — the current page is not a link. */
  href?: string;
};

/**
 * Wayfinding trail, e.g. School → Discipline → Senior 6 A → John Doe.
 *
 * The last entry always renders as the current page regardless of whether it
 * carries an href, so callers can build the trail generically.
 *
 * On phones the full trail is noise (it starts with the school, already in the
 * header) and its links are too small to tap, so below `md` it becomes one
 * 44 px "← Parent" link to the nearest linked crumb (MASTER §6.6).
 */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  if (items.length === 0) {
    return null;
  }

  const parent = items
    .slice(0, -1)
    .reverse()
    .find((item) => item.href);

  return (
    <>
      {parent?.href ? (
        <nav aria-label="Back" className="-ml-2 md:hidden" data-print="hide">
          <Link
            href={parent.href}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden />
            {parent.label}
          </Link>
        </nav>
      ) : null}
    <Breadcrumb className="hidden md:block" data-print="hide">
      <BreadcrumbList>
        {items.map((item, index) => {
          const isLast = index === items.length - 1;

          return (
            <Fragment key={`${item.label}-${index}`}>
              <BreadcrumbItem>
                {isLast || !item.href ? (
                  <BreadcrumbPage className="font-medium">
                    {item.label}
                  </BreadcrumbPage>
                ) : (
                  // Base UI composes through `render` rather than `asChild`.
                  <BreadcrumbLink render={<Link href={item.href} />}>
                    {item.label}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {isLast ? null : <BreadcrumbSeparator />}
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
    </>
  );
}
