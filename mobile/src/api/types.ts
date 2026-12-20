/** Shapes returned by /api/mobile/v1 (see context/mobile-api.md in the web app). */

export type Role = "SCHOOL_ADMIN" | "STAFF" | "SYSTEM_MONITOR";

export type FeatureKey =
  | "students"
  | "staff"
  | "discipline"
  | "messaging"
  | "studies"
  | "timetable"
  | "attendance"
  | "permissions"
  | "reports";

export type School = { id: string; name: string; role: Role; features: FeatureKey[] };

export type Me = {
  user: { id: string; name: string; signInName: string; isSystemMonitor: boolean };
  schools: School[];
};

export type TokenPair = {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

export type StudentStatus = "ACTIVE" | "INACTIVE" | "GRADUATED" | "TRANSFERRED" | "EXPELLED";

export type StudentSearchResult = {
  id: string;
  studentNumber: string;
  name: string;
  status: StudentStatus;
  className: string | null;
  hasParent1Phone: boolean;
};

export type PermissionStatus = "upcoming" | "out" | "overdue" | "returned";

export type StudentCard = {
  id: string;
  studentNumber: string;
  name: string;
  status: StudentStatus;
  gender: string | null;
  className: string | null;
  photoUrl: string | null;
  parent1: { name: string | null; phone: string | null; canCall: boolean };
  parent2: { name: string | null; phone: string | null };
  points: { term: string; current: number; deducted: number } | null;
  openPermission: {
    id: string;
    destination: string;
    departsAt: string;
    returnsBy: string;
    status: PermissionStatus;
  } | null;
};

export type PermissionRow = {
  id: string;
  destination: string;
  reason: string;
  departsAt: string;
  returnsBy: string;
  returnedAt: string | null;
  status: PermissionStatus;
  student: { id: string; studentNumber: string; name: string; hasParent1Phone: boolean };
  grantedBy: string;
  returnRecordedBy: string | null;
  parentNotice: { status: string } | null;
};

export type PermissionSummary = Record<PermissionStatus, number> & { all: number; grantedToday: number };

export type PermissionList = {
  summary: PermissionSummary;
  page: number;
  pageCount: number;
  total: number;
  permissions: PermissionRow[];
};

export type Violation = {
  id: string;
  name: string;
  category: string;
  defaultDeduction: number;
  description: string | null;
};

export type ParentNotice = { ok: true; to: string } | { ok: false; error: string } | null;
