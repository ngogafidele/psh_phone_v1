import { GraduationCap, Mail, Phone, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  changeStaffRoleAction,
  resetStaffPasswordAction,
  setDisciplineManagerAction,
  setStudiesManagerAction,
} from "@/app/schools/[schoolId]/(workspace)/staff/actions";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmActionButton } from "@/components/shared/confirm-action-button";
import { DownloadMenu } from "@/components/shared/download-menu";
import { ProfilePhoto } from "@/components/shared/profile-photo";
import { ResetPasswordDialog } from "@/components/shared/reset-password-dialog";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { STAFF_STATUS_TONE } from "@/lib/status-tones";
import { Card } from "@/components/ui/card";
import { AssignmentDialog } from "@/components/staff/assignment-dialog";
import { AssignmentList } from "@/components/staff/assignment-list";
import { ChangeRoleDialog } from "@/components/staff/change-role-dialog";
import { StudiesManagerDialog } from "@/components/staff/studies-manager-dialog";
import { DisciplineManagerDialog } from "@/components/staff/discipline-manager-dialog";
import { EditStaffDialog } from "@/components/staff/edit-staff-dialog";
import { AttendancePanel } from "@/components/staff/attendance-panel";
import { LeavePanel } from "@/components/staff/leave-panel";
import { deleteStaffMemberAction } from "@/lib/actions/deletions";
import { canUseFeature, requireSchoolAccess } from "@/lib/authz";
import {
  EMPLOYMENT_TYPE_LABELS,
  formatDate,
  GENDER_LABELS,
  SCHOOL_ROLE_LABELS,
  STAFF_STATUS_LABELS,
  positionLabelsFor,
  staffPositionLabel,
} from "@/lib/format";
import { accountSummary, signInNameOf } from "@/lib/account-names";
import { SchoolRole, StaffPosition, SystemRole } from "@/lib/generated/prisma/enums";
import {
  findVisibleStaffProfile,
  getStaffAttendance,
  getStaffTeachingLoad,
  listAssignableClasses,
  listStaffAssignments,
  listStaffLeave,
  listSubjects,
  yearsOfService,
} from "@/lib/queries/staff";
import {
  canResetStaffLogin,
  isInPost,
  isTeachingPosition,
  mayChangeStaffLogin,
} from "@/lib/staff";
import { levelOrder } from "@/lib/studies";
import { wordingFor } from "@/lib/wording";

type Params = PageProps<"/schools/[schoolId]/staff/[staffId]">;

export async function generateMetadata(props: Params): Promise<Metadata> {
  const { schoolId, staffId } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const member = await findVisibleStaffProfile(access, staffId);

  return { title: member ? member.name : "Staff" };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value ?? "—"}</dd>
    </div>
  );
}

export default async function StaffProfilePage(props: Params) {
  const { schoolId, staffId } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const { school, role, user, isMonitor } = access;

  // Scoped to the school, and for staff to their own record: anything else is
  // simply not found.
  const member = await findVisibleStaffProfile(access, staffId);

  if (!member) {
    notFound();
  }

  const [assignments, classes, subjects, attendance, leave] = await Promise.all([
    listStaffAssignments(school.id, member.id),
    listAssignableClasses(school.id),
    listSubjects(school.id),
    getStaffAttendance(school.id, member.id),
    listStaffLeave(school.id, member.id),
  ]);

  const { name } = member;
  const service = yearsOfService(member.hireDate, member.endDate);
  // Each level has its own subjects; the form lists them level by level.
  const inLevelOrder = levelOrder(school);
  const subjectsInLevelOrder = [...subjects].sort((a, b) => inLevelOrder(a.level, b.level));
  // Timetabling is administrative; the action enforces this too.
  const canManageAssignments = role !== SchoolRole.STAFF;
  // Mirrors `resetStaffPasswordAction`, which decides again on its own.
  const account = member.user;
  const canResetPassword =
    account !== null &&
    account.isActive &&
    account.id !== user.id &&
    (role === "SYSTEM_MONITOR"
      ? account.systemRole === SystemRole.USER
      : role === SchoolRole.SCHOOL_ADMIN && canResetStaffLogin(account, school.id));
  // Their standing in this school; mirrors `changeStaffRoleAction`.
  const membershipHere =
    account?.memberships.find(
      (membership) => membership.schoolId === school.id && membership.isActive,
    ) ?? null;
  const canChangeRole =
    role !== SchoolRole.STAFF && membershipHere !== null && account?.id !== user.id;
  // Edit details (2026-12-11): administrators, and monitors whatever view they
  // chose. `updateStaffMemberAction` decides again on its own.
  const canEditDetails = isMonitor || role !== SchoolRole.STAFF;
  const load = canEditDetails ? await getStaffTeachingLoad(school.id, member.id) : null;
  const isoDate = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : "");
  // Studies managers (2026-12-16): shown while the school uses Studies; given
  // or taken back by administrators and monitors, whatever view a monitor
  // chose. `setStudiesManagerAction` decides again on its own.
  const showStudies = await canUseFeature(access, "studies");
  const isDos = member.position === StaffPosition.DOS;
  const canSetStudiesManager = (isMonitor || role !== SchoolRole.STAFF) && !isDos;
  // Discipline managers (2026-12-16), the same way. A matron or patron
  // manages the violations list by position, and only that.
  const showDiscipline = await canUseFeature(access, "discipline");
  const isMatronOrPatron =
    member.position === StaffPosition.MATRON || member.position === StaffPosition.PATRON;
  const canSetDisciplineManager = isMonitor || role !== SchoolRole.STAFF;
  const w = wordingFor(school);
  // A TVET school's head teacher is its School Manager (2026-12-16).
  const positionLabels = positionLabelsFor(w);

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Staff", href: `/schools/${school.id}/staff` },
          { label: name },
        ]}
      />

      <PageHeader
        title={name}
        description={`Staff ID ${member.staffNumber}`}
        actions={
          <>
            <StatusBadge tone={STAFF_STATUS_TONE[member.status]}>
              {STAFF_STATUS_LABELS[member.status]}
            </StatusBadge>
            {/* Whoever may open this profile may download it. */}
            <DownloadMenu
              pdf={`/schools/${school.id}/staff/${member.id}/export?format=pdf`}
              excel={`/schools/${school.id}/staff/${member.id}/export`}
            />
            {canEditDetails && load ? (
              <EditStaffDialog
                schoolId={school.id}
                staffMemberId={member.id}
                staffNumber={member.staffNumber}
                staffName={name}
                values={{
                  name: member.name,
                  gender: member.gender,
                  dateOfBirth: isoDate(member.dateOfBirth),
                  phone: member.phone ?? "",
                  email: member.email ?? "",
                  position: member.position,
                  positionOther: member.positionOther ?? "",
                  employmentType: member.employmentType,
                  department: member.department ?? "",
                  qualification: member.qualification ?? "",
                  hireDate: isoDate(member.hireDate),
                  status: member.status,
                  endDate: isoDate(member.endDate),
                }}
                load={load}
                login={
                  account
                    ? {
                        changes: mayChangeStaffLogin(
                          isMonitor ? "SYSTEM_MONITOR" : role,
                          account,
                          school.id,
                        ),
                        email: account.email,
                        signsInWithEmail:
                          account.username === null &&
                          account.email !== null &&
                          !account.mustChangePassword,
                      }
                    : null
                }
                isSelf={account?.id === user.id}
                subjectWord={w.subject}
                subjectsWord={w.subjects}
                positionLabels={positionLabels}
              />
            ) : null}
            {role === "SYSTEM_MONITOR" ? (
              <ConfirmActionButton
                kind="delete"
                label="Delete staff member"
                title={`Delete ${name}?`}
                description={`They leave the staff list and every count, and their teaching posts are ended.${
                  account
                    ? " Their login loses access to this school, and an account link they have not used stops working unless they belong to another school, which is unaffected."
                    : ""
                } Their records are kept, and you can restore them from Deleted on the System page.`}
                confirmLabel="Delete staff member"
                success={`${name} deleted.`}
                action={deleteStaffMemberAction.bind(null, school.id, member.id)}
                redirectTo={`/schools/${school.id}/staff`}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="gap-5 px-5 lg:col-span-2">
          <div className="flex items-center gap-4">
            <ProfilePhoto
              schoolId={school.id}
              kind="staff"
              ownerId={member.id}
              name={name}
              publicId={member.photoPublicId}
              canEdit={role !== SchoolRole.STAFF}
            />
            <div className="min-w-0 space-y-1">
              <p className="truncate text-lg font-semibold tracking-tight">
                {name}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary">
                  {staffPositionLabel(member, positionLabels)}
                </Badge>
                {isTeachingPosition(member.position) ? (
                  <Badge variant="outline">Teaching</Badge>
                ) : null}
                {showStudies && member.studiesManager && !isDos ? (
                  <Badge variant="outline">Studies manager</Badge>
                ) : null}
                {showDiscipline && member.disciplineManager ? (
                  <Badge variant="outline">Discipline manager</Badge>
                ) : null}
                {member.department ? (
                  <span className="text-sm text-muted-foreground">
                    {member.department}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <h2 className="text-base font-semibold tracking-tight">Employment</h2>
            <dl className="grid gap-4 sm:grid-cols-3">
              <Detail label="Staff ID" value={member.staffNumber} />
              <Detail
                label="Position"
                value={staffPositionLabel(member, positionLabels)}
              />
              <Detail
                label="Contract"
                value={EMPLOYMENT_TYPE_LABELS[member.employmentType]}
              />
              <Detail label="Department" value={member.department} />
              <Detail label="Hire date" value={formatDate(member.hireDate)} />
              <Detail
                label="Service"
                value={`${service} ${service === 1 ? "year" : "years"}`}
              />
              {member.endDate ? (
                <Detail label="End date" value={formatDate(member.endDate)} />
              ) : null}
              <Detail label="Qualification" value={member.qualification} />
            </dl>
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <h2 className="text-base font-semibold tracking-tight">Personal &amp; contact</h2>
            <dl className="grid gap-4 sm:grid-cols-3">
              <Detail label="Gender" value={GENDER_LABELS[member.gender]} />
              <Detail
                label="Date of birth"
                value={member.dateOfBirth ? formatDate(member.dateOfBirth) : null}
              />
              <Detail
                label="Phone"
                value={
                  member.phone ? (
                    <span className="flex items-center gap-1.5">
                      <Phone
                        className="size-3.5 text-muted-foreground"
                        aria-hidden
                      />
                      {/* Dials on a touch screen; plain text with a mouse,
                          where tel: would hand off to another app (SF-18). */}
                      <a
                        href={`tel:${member.phone.replace(/[^\d+]/g, "")}`}
                        className="hidden min-h-11 items-center text-primary underline underline-offset-2 pointer-coarse:inline-flex"
                      >
                        {member.phone}
                      </a>
                      <span className="pointer-coarse:hidden">{member.phone}</span>
                    </span>
                  ) : null
                }
              />
              <Detail
                label="Email"
                value={
                  member.email ? (
                    <span className="flex items-center gap-1.5">
                      <Mail
                        className="size-3.5 text-muted-foreground"
                        aria-hidden
                      />
                      <span className="truncate">{member.email}</span>
                    </span>
                  ) : null
                }
              />
            </dl>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="gap-3 px-5">
            <h2 className="text-base font-semibold tracking-tight">System access</h2>
            {member.user ? (
              <div className="space-y-1.5">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <ShieldCheck
                    className="size-4 text-success-strong"
                    aria-hidden
                  />
                  Linked to a login account
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {accountSummary(member.user)}
                </p>
                {membershipHere ? (
                  <p className="text-sm">
                    <span className="text-muted-foreground">Role here: </span>
                    <span className="font-medium">
                      {SCHOOL_ROLE_LABELS[membershipHere.role]}
                    </span>
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No active access to this school.
                  </p>
                )}
                {!member.user.isActive ? (
                  <StatusBadge tone="warning">
                    Account deactivated
                  </StatusBadge>
                ) : member.user.mustChangePassword ? (
                  <StatusBadge tone="warning">
                    Password not set yet
                  </StatusBadge>
                ) : null}
                {canResetPassword || (canChangeRole && membershipHere) ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {canChangeRole && membershipHere ? (
                      <ChangeRoleDialog
                        name={name}
                        currentRole={membershipHere.role}
                        change={changeStaffRoleAction.bind(null, school.id, member.id)}
                      />
                    ) : null}
                    {canResetPassword ? (
                      <ResetPasswordDialog
                        name={name}
                        signInName={signInNameOf(member.user)}
                        reset={resetStaffPasswordAction.bind(null, school.id, member.id)}
                        viewer={role === "SYSTEM_MONITOR" ? "monitor" : "school"}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No login account is linked to this staff record. They appear in
                the directory but cannot sign in.
              </p>
            )}
          </Card>

          {showStudies ? (
            <Card className="gap-3 px-5">
              <h2 className="text-base font-semibold tracking-tight">Studies</h2>
              <div className="space-y-1.5 text-sm">
                {isDos || member.studiesManager ? (
                  <p className="flex items-center gap-2 font-medium">
                    <GraduationCap className="size-4 text-success-strong" aria-hidden />
                    {isDos ? "Manages Studies as Director of Studies" : "Studies manager"}
                  </p>
                ) : (
                  <p className="text-muted-foreground">
                    {isTeachingPosition(member.position)
                      ? `Enters marks only for the ${w.subjects} they teach.`
                      : "Does not manage Studies."}
                  </p>
                )}
                {(isDos || member.studiesManager) ? (
                  <p className="text-muted-foreground">
                    Subjects, every {w.subject}&apos;s marks, remarks, report cards and
                    downloads, and the timetables.
                  </p>
                ) : null}
                {!isDos && member.studiesManagerSetAt ? (
                  <p className="text-xs text-muted-foreground">
                    {member.studiesManager ? "Made Studies manager" : "Stopped managing Studies"}{" "}
                    {formatDate(member.studiesManagerSetAt)}
                    {member.studiesManagerSetBy ? ` by ${member.studiesManagerSetBy.name}` : ""}.
                  </p>
                ) : null}
                {(isDos || member.studiesManager) && !isInPost(member.status) ? (
                  <p className="text-xs text-muted-foreground">
                    Not while {STAFF_STATUS_LABELS[member.status].toLowerCase()}: it counts only while they are in post.
                  </p>
                ) : null}
                {member.studiesManager && !isDos && !member.user ? (
                  <p className="text-xs text-muted-foreground">
                    It takes effect once they have a login.
                  </p>
                ) : null}
              </div>
              {canSetStudiesManager ? (
                <div className="pt-1">
                  <StudiesManagerDialog
                    name={name}
                    isManager={member.studiesManager}
                    change={setStudiesManagerAction.bind(null, school.id, member.id)}
                  />
                </div>
              ) : null}
            </Card>
          ) : null}

          {showDiscipline ? (
            <Card className="gap-3 px-5">
              <h2 className="text-base font-semibold tracking-tight">Discipline</h2>
              <div className="space-y-1.5 text-sm">
                {member.disciplineManager ? (
                  <>
                    <p className="flex items-center gap-2 font-medium">
                      <ShieldAlert className="size-4 text-success-strong" aria-hidden />
                      Discipline manager
                    </p>
                    <p className="text-muted-foreground">
                      The violations list, the red line, decisions, a violation for a
                      whole class, and editing and deleting any record, as an
                      administrator. Not the current term.
                    </p>
                  </>
                ) : (
                  <p className="text-muted-foreground">
                    {isMatronOrPatron
                      ? "Records violations, edits their own records, and manages the violations list."
                      : "Records violations and edits their own records."}
                  </p>
                )}
                {member.disciplineManagerSetAt ? (
                  <p className="text-xs text-muted-foreground">
                    {member.disciplineManager
                      ? "Made Discipline manager"
                      : "Stopped managing Discipline"}{" "}
                    {formatDate(member.disciplineManagerSetAt)}
                    {member.disciplineManagerSetBy
                      ? ` by ${member.disciplineManagerSetBy.name}`
                      : ""}
                    .
                  </p>
                ) : null}
                {member.disciplineManager && !isInPost(member.status) ? (
                  <p className="text-xs text-muted-foreground">
                    Not while {STAFF_STATUS_LABELS[member.status].toLowerCase()}: it counts only while they are in post.
                  </p>
                ) : null}
                {member.disciplineManager && !member.user ? (
                  <p className="text-xs text-muted-foreground">
                    It takes effect once they have a login.
                  </p>
                ) : null}
              </div>
              {canSetDisciplineManager ? (
                <div className="pt-1">
                  <DisciplineManagerDialog
                    name={name}
                    isManager={member.disciplineManager}
                    change={setDisciplineManagerAction.bind(null, school.id, member.id)}
                  />
                </div>
              ) : null}
            </Card>
          ) : null}

          <Card className="gap-3 px-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight">Assignments</h2>
              {canManageAssignments ? (
                <AssignmentDialog
                  schoolId={school.id}
                  staffMemberId={member.id}
                  staffName={name}
                  classes={classes}
                  subjects={subjectsInLevelOrder}
                  wording={wordingFor(school)}
                />
              ) : null}
            </div>

            <AssignmentList
              schoolId={school.id}
              assignments={assignments}
              canManage={canManageAssignments}
              staffName={name}
              wording={wordingFor(school)}
            />
          </Card>
        </div>
      </div>

      <AttendancePanel
        schoolId={school.id}
        staffMemberId={member.id}
        staffName={name}
        termName={attendance.term?.name ?? null}
        records={attendance.records}
        summary={attendance.summary}
      />

      <LeavePanel
        schoolId={school.id}
        staffMemberId={member.id}
        staffName={name}
        requests={leave}
        canDecide={canManageAssignments}
      />
    </main>
  );
}
