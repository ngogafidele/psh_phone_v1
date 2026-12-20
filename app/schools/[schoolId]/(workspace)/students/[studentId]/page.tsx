import {
  ChevronRight,
  GraduationCap,
  KeyRound,
  Mail,
  Phone,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { ConfirmActionButton } from "@/components/shared/confirm-action-button";
import { DownloadMenu } from "@/components/shared/download-menu";
import { ProfilePhoto } from "@/components/shared/profile-photo";
import { CallGuardianButton } from "@/components/students/call-guardian-button";
import { EditStudentDialog } from "@/components/students/edit-student-dialog";
import { Parent1PhoneCell } from "@/components/students/student-table";
import { studentFormValues } from "@/components/students/student-form-values";
import { ReportCardsMenu } from "@/components/studies/marks/report-cards-menu";
import { StatusBadge } from "@/components/shared/status-badge";
import { STUDENT_STATUS_TONE } from "@/lib/status-tones";
import { Card } from "@/components/ui/card";
import { deleteStudentAction } from "@/lib/actions/deletions";
import { UndoExpulsionButton } from "@/components/discipline/undo-expulsion-button";
import { canUseFeature, requireSchoolAccess } from "@/lib/authz";
import {
  formatDate,
  GENDER_LABELS,
  STUDENT_STATUS_LABELS,
} from "@/lib/format";
import { SchoolRole, StudentStatus } from "@/lib/generated/prisma/enums";
import { normaliseRwandanPhone } from "@/lib/messaging/provider";
import { listClassTerms } from "@/lib/queries/marks";
import { canManageStudies, isSeniorMember } from "@/lib/queries/staff";
import { getStudentProfile } from "@/lib/queries/students";
import { cn } from "@/lib/utils";
import { wordingFor } from "@/lib/wording";

type Params = PageProps<"/schools/[schoolId]/students/[studentId]">;

export async function generateMetadata(props: Params): Promise<Metadata> {
  const { schoolId, studentId } = await props.params;
  const { school } = await requireSchoolAccess(schoolId);
  const profile = await getStudentProfile(school.id, studentId);

  return {
    title: profile
      ? profile.student.name
      : "Student",
  };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium break-words">{value ?? "—"}</dd>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-base font-semibold tracking-tight">{children}</h2>;
}

/**
 * The student profile (student-profile.md). On a phone, in reading order:
 * who the student is, then Parent 1 with a Call button (the most common reason
 * to open the page), then details, enrolment history and links to the
 * student's other records. From `lg`, the parent cards stay in a left column
 * beside the rest.
 */
export default async function StudentProfilePage(props: Params) {
  const { schoolId, studentId } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const { school, role } = access;
  const w = wordingFor(school);
  // Ordinary staff see the guardian's number but get no way to dial it.
  const canCall = await isSeniorMember(access);
  const canEdit = role !== SchoolRole.STAFF;

  // Scoped to the school: another school's studentId is simply not found.
  const profile = await getStudentProfile(school.id, studentId);

  if (!profile) {
    notFound();
  }

  const { student, currentEnrollment, enrollments } = profile;
  const { name } = student;

  const [studiesOn, disciplineOn, permissionsOn] = await Promise.all([
    canUseFeature(access, "studies"),
    canUseFeature(access, "discipline"),
    canUseFeature(access, "permissions"),
  ]);

  // Report cards for the class the student is in now, when the school uses
  // Studies and the class's year has terms; only for who manages Studies
  // (2026-12-16), as the route decides again.
  const reportCardTerms =
    currentEnrollment && studiesOn && (await canManageStudies(access))
      ? await listClassTerms(school.id, currentEnrollment.class.academicYearId)
      : [];

  const parent1Phone = student.parent1Phone?.trim() || null;
  const parent1Usable = parent1Phone !== null && normaliseRwandanPhone(parent1Phone) !== null;

  // Links to the student's records in features this person can open (Q2).
  const records: { label: string; hint: string; href: string; Icon: LucideIcon }[] = [
    ...(disciplineOn
      ? [
          {
            label: "Discipline",
            hint: "Conduct marks and violations",
            href: `/schools/${school.id}/discipline/students/${student.id}`,
            Icon: ShieldAlert,
          },
        ]
      : []),
    ...(studiesOn && currentEnrollment
      ? [
          {
            label: "Marks and results",
            hint: `${currentEnrollment.class.name} results`,
            href: `/schools/${school.id}/studies/classes/${currentEnrollment.class.id}/results`,
            Icon: GraduationCap,
          },
        ]
      : []),
    ...(permissionsOn
      ? [
          {
            label: "Permissions",
            hint: "Permissions to leave the school",
            href: `/schools/${school.id}/permissions`,
            Icon: KeyRound,
          },
        ]
      : []),
  ];

  const address =
    [student.village, student.cell, student.sector, student.district]
      .filter(Boolean)
      .join(", ") || null;

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Students", href: `/schools/${school.id}/students` },
          ...(currentEnrollment
            ? [
                {
                  label: currentEnrollment.class.name,
                  href: `/schools/${school.id}/students/classes/${currentEnrollment.class.id}`,
                },
              ]
            : []),
          { label: name },
        ]}
      />

      {/* Identity: one block, the name once (SP-05). */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <ProfilePhoto
            schoolId={school.id}
            kind="students"
            ownerId={student.id}
            name={name}
            publicId={student.photoPublicId}
            canEdit={canEdit}
          />
          <div className="min-w-0 space-y-1">
            <h1 className="text-xl font-semibold tracking-tight break-words md:text-2xl">
              {name}
            </h1>
            <p className="text-sm text-muted-foreground">
              Student ID <span className="font-mono text-foreground">{student.studentNumber}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <StatusBadge tone={STUDENT_STATUS_TONE[student.status]}>
                {STUDENT_STATUS_LABELS[student.status]}
              </StatusBadge>
              {currentEnrollment ? (
                <Link
                  href={`/schools/${school.id}/students/classes/${currentEnrollment.class.id}`}
                  className="inline-flex h-6 items-center rounded-md text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
                >
                  {currentEnrollment.class.name} · {currentEnrollment.academicYear.name}
                </Link>
              ) : (
                <span className="text-sm text-muted-foreground">Not currently in {w.aClass}</span>
              )}
              {/* Undo expulsion (2026-11-28): administrators and monitors, while
                  the school uses Discipline, where expulsions are decided. */}
              {student.status === StudentStatus.EXPELLED && canEdit && disciplineOn ? (
                <UndoExpulsionButton schoolId={school.id} studentId={student.id} studentName={name} wording={w} />
              ) : null}
            </div>
          </div>
        </div>

        <div
          data-print="hide"
          className="flex flex-wrap items-center gap-2 sm:shrink-0 max-sm:[&>[data-slot=button]]:grow"
        >
          {canEdit ? (
            <EditStudentDialog
              schoolId={school.id}
              studentId={student.id}
              studentNumber={student.studentNumber}
              studentName={name}
              values={studentFormValues(student)}
              wording={w}
            />
          ) : null}
          {currentEnrollment && reportCardTerms.length > 0 ? (
            <ReportCardsMenu
              schoolId={school.id}
              classId={currentEnrollment.class.id}
              className={currentEnrollment.class.name}
              terms={reportCardTerms.map(({ id, name: termName, isCurrent }) => ({ id, name: termName, isCurrent }))}
              studentId={student.id}
            />
          ) : null}
          <DownloadMenu
            pdf={`/schools/${school.id}/students/${student.id}/export?format=pdf`}
            excel={`/schools/${school.id}/students/${student.id}/export`}
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        {/* Parents: straight under the identity on a phone (SP-01). */}
        <div className="space-y-4 lg:sticky lg:top-20">
          <Card className="gap-4 px-4 sm:px-5">
            <SectionTitle>Parent 1</SectionTitle>
            <dl className="space-y-3">
              <Detail label="Name" value={student.parent1Name} />
              <Detail
                label="Phone"
                value={
                  parent1Usable ? (
                    <span className="flex items-center gap-1.5">
                      <Phone className="size-3.5 text-muted-foreground" aria-hidden />
                      {canCall ? (
                        <CallGuardianButton
                          variant="inline"
                          phone={parent1Phone}
                          parentName={student.parent1Name}
                          studentName={name}
                        />
                      ) : (
                        <span className="tabular-nums">{parent1Phone}</span>
                      )}
                    </span>
                  ) : (
                    // An unusable number is not offered for calling (SP-03).
                    <Parent1PhoneCell phone={student.parent1Phone} />
                  )
                }
              />
            </dl>

            {parent1Usable && canCall ? (
              // The page's main action on a touch screen (SP-02).
              <CallGuardianButton
                variant="button"
                phone={parent1Phone}
                parentName={student.parent1Name}
                studentName={name}
              />
            ) : null}

            {!parent1Usable && canEdit ? (
              <div data-print="hide">
                <EditStudentDialog
                  trigger="phone"
                  schoolId={school.id}
                  studentId={student.id}
                  studentNumber={student.studentNumber}
                  studentName={name}
                  values={studentFormValues(student)}
                  wording={w}
                />
              </div>
            ) : null}
          </Card>

          {/* Parent 2 is on record only: never texted, and not offered for calling. */}
          {student.parent2Name || student.parent2Phone ? (
            <Card className="gap-4 px-4 sm:px-5">
              <SectionTitle>Parent 2</SectionTitle>
              <dl className="space-y-3">
                <Detail label="Name" value={student.parent2Name} />
                <Detail
                  label="Phone"
                  value={
                    student.parent2Phone ? (
                      <span className="tabular-nums">{student.parent2Phone}</span>
                    ) : null
                  }
                />
              </dl>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Card className="gap-4 px-4 sm:px-5">
            <SectionTitle>Details</SectionTitle>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Detail label="Gender" value={student.gender ? GENDER_LABELS[student.gender] : null} />
              <Detail
                label="Date of birth"
                value={student.dateOfBirth ? formatDate(student.dateOfBirth) : null}
              />
              <Detail label="Admission date" value={formatDate(student.admissionDate)} />
              <Detail label="Student phone" value={student.phone} />
              <Detail
                label="Student email"
                value={
                  student.email ? (
                    <span className="flex items-center gap-1.5">
                      <Mail className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 break-all">{student.email}</span>
                    </span>
                  ) : null
                }
              />
              <Detail label="Address" value={address} />
            </dl>
          </Card>

          <Card className="gap-3 px-4 sm:px-5">
            <SectionTitle>Enrolment history</SectionTitle>
            {enrollments.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No enrolments recorded for the current academic year.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {enrollments.map((enrollment) => (
                  <li
                    key={enrollment.id}
                    className={cn(
                      "flex items-start justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0",
                      // Ended rows stay, but step back (SP-07).
                      !enrollment.isActive && "text-muted-foreground",
                    )}
                  >
                    <div className="min-w-0">
                      <p className={cn("font-medium break-words", enrollment.isActive && "text-foreground")}>
                        {enrollment.class.name} · {enrollment.academicYear.name}
                      </p>
                      <p className="text-muted-foreground">
                        From {formatDate(enrollment.enrolledAt)}
                        {enrollment.endedAt ? ` to ${formatDate(enrollment.endedAt)}` : ""}
                      </p>
                    </div>
                    {enrollment.isActive ? (
                      <StatusBadge tone="success">Current</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">Ended</StatusBadge>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {records.length > 0 ? (
            <Card data-print="hide" className="gap-3 px-4 sm:px-5">
              <SectionTitle>More about this student</SectionTitle>
              <ul className="-mx-2">
                {records.map(({ label, hint, href, Icon }) => (
                  <li key={label}>
                    <Link
                      href={href}
                      className="flex min-h-11 items-center gap-3 rounded-lg px-2 py-2 text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{label}</span>
                        <span className="block text-muted-foreground">{hint}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {/* Away from Edit, in its own place (SP-06). System Monitors only. */}
          {role === "SYSTEM_MONITOR" ? (
            <section
              data-print="hide"
              aria-labelledby="delete-student"
              className="flex flex-col gap-3 rounded-xl border border-danger/40 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
            >
              <div className="space-y-1">
                <h2 id="delete-student" className="text-base font-semibold tracking-tight">
                  Delete student
                </h2>
                <p className="text-sm text-muted-foreground">
                  Removes {name} from every list. You can restore them from Deleted.
                </p>
              </div>
              <ConfirmActionButton
                kind="delete"
                label="Delete student"
                title={`Delete ${name}?`}
                description={`They leave every list, ${w.class}, count and search, and their current ${w.class} enrolment is ended. Their records are kept, and you can restore them from Deleted on the System page; they come back with no ${w.class}.`}
                confirmLabel="Delete student"
                success={`${name} deleted.`}
                action={deleteStudentAction.bind(null, school.id, student.id)}
                redirectTo={`/schools/${school.id}/students/list`}
              />
            </section>
          ) : null}
        </div>
      </div>
    </main>
  );
}
