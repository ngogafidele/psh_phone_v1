import { Download } from "lucide-react";
import type { Metadata } from "next";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { AcademicCalendar } from "@/components/settings/academic-calendar";
import { SchoolInvoices } from "@/components/settings/school-invoices";
import { SchoolProfileForm } from "@/components/settings/school-profile-form";
import { ProfilePhoto } from "@/components/shared/profile-photo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireSchoolAdmin } from "@/lib/authz";
import { listSchoolInvoices } from "@/lib/queries/invoices";
import { getProfileEditor, getSchoolCalendar } from "@/lib/queries/settings";
import { wordingFor } from "@/lib/wording";

export const metadata: Metadata = {
  title: "Settings",
};

/**
 * Settings (2026-11-09): the school's profile and its academic calendar;
 * since 2026-12-02 also its invoices from Prime Systems Hub, read only.
 *
 * School administrators and System Monitors only (a monitor viewing as staff
 * still reaches it); anyone else gets a 404. Not a feature in
 * `lib/features.ts`, so it cannot be switched off. Every action checks access
 * again on its own.
 */
export default async function SettingsPage(props: PageProps<"/schools/[schoolId]/settings">) {
  const { schoolId } = await props.params;
  const { school } = await requireSchoolAdmin(schoolId);

  const [calendar, editor, invoices] = await Promise.all([
    getSchoolCalendar(school.id),
    getProfileEditor(school.id),
    listSchoolInvoices(school.id),
  ]);

  return (
    <main id="main" tabIndex={-1} className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: school.name, href: `/schools/${school.id}` }, { label: "Settings" }]} />
      <PageHeader title="Settings" description="The school's details, its academic calendar and its invoices." />

      <section aria-labelledby="school-profile" className="space-y-4">
        <div className="space-y-1">
          <h2 id="school-profile" className="text-lg font-semibold tracking-tight">
            School profile
          </h2>
          <p className="text-sm text-muted-foreground">
            How the school appears on every page and on its report cards.
            {editor ? ` Last changed by ${editor}.` : null}
          </p>
        </div>

        <Card className="p-4 sm:p-6">
          <div className="flex flex-col gap-6 md:flex-row">
            <div className="flex shrink-0 flex-col items-center gap-2">
              <ProfilePhoto
                schoolId={school.id}
                kind="school"
                ownerId={school.id}
                name={school.name}
                publicId={school.logoPublicId}
                canEdit
              />
              <span className="text-xs text-muted-foreground">Logo</span>
            </div>
            <div className="min-w-0 flex-1">
              <SchoolProfileForm
                schoolId={school.id}
                values={{
                  name: school.name,
                  location: school.location,
                  phone: school.phone,
                  email: school.email,
                  postalAddress: school.postalAddress,
                }}
              />
            </div>
          </div>
        </Card>
      </section>

      <section aria-labelledby="academic-calendar" className="space-y-4">
        <div className="space-y-1">
          <h2 id="academic-calendar" className="text-lg font-semibold tracking-tight">
            Academic calendar
          </h2>
          <p className="text-sm text-muted-foreground">
            Pages open on the current term and its year: {wordingFor(school).class} rosters, discipline scores and new student IDs
            follow it.
          </p>
        </div>
        <AcademicCalendar schoolId={school.id} calendar={calendar} wording={wordingFor(school)} />
      </section>

      <section aria-labelledby="school-invoices" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h2 id="school-invoices" className="text-lg font-semibold tracking-tight">
              Invoices
            </h2>
            <p className="text-sm text-muted-foreground">
              What Prime Systems Hub has invoiced the school, and whether it has been paid. Each PDF has the bank
              details to pay by.
            </p>
          </div>
          {invoices.invoices.length > 0 ? (
            <Button
              variant="outline"
              className="shrink-0"
              nativeButton={false}
              render={<a href={`/schools/${school.id}/settings/invoices/download`} download />}
            >
              <Download /> Download PDF
            </Button>
          ) : null}
        </div>
        <SchoolInvoices schoolId={school.id} list={invoices} />
      </section>
    </main>
  );
}
