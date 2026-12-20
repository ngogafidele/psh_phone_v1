import {
  BarChart3,
  Briefcase,
  CalendarCheck,
  CalendarClock,
  GraduationCap,
  KeyRound,
  MessagesSquare,
  ShieldAlert,
  Users,
  type LucideIcon,
} from "lucide-react";

/**
 * The school features, in the order they appear on the dashboard and in the
 * workspace sidebar. This is the single source of truth: icons, accents,
 * copy and routes all come from here, so adding a feature in a later phase is
 * one entry rather than a hunt through the UI.
 *
 * Enabled features lead; the rest are routed but not shown until built.
 */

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

/**
 * Accent classes are written out in full rather than interpolated, because
 * Tailwind only keeps classes it can see as complete strings at build time.
 */
export type FeatureAccent = {
  /** Tinted icon chip on the feature card. */
  icon: string;
  /** Thin colour bar that identifies the feature without flooding the card. */
  bar: string;
  /** Left border used for the active item in the sidebar. */
  active: string;
};

export type Feature = {
  key: FeatureKey;
  name: string;
  description: string;
  Icon: LucideIcon;
  accent: FeatureAccent;
  /**
   * False until the feature is built: it is left out of the dashboard and
   * sidebar, and its routed page renders `ComingSoon`.
   */
  enabled: boolean;
  /**
   * True for a feature a System Monitor cannot switch off for a school. Every
   * other feature, including any added later, can be switched off per school
   * (`SchoolFeatureSetting`) without further code.
   */
  alwaysOn?: boolean;
};

export const FEATURES: readonly Feature[] = [
  {
    key: "students",
    name: "Students",
    description: "Physical classes, enrolment and individual student records.",
    Icon: Users,
    accent: {
      icon: "bg-blue-50 text-blue-700",
      bar: "bg-blue-600",
      active: "border-blue-600",
    },
    enabled: true,
    // The core: Discipline, Permissions and Messaging all act on students.
    alwaysOn: true,
  },
  {
    key: "staff",
    name: "Staff",
    description: "Staff directory, posts, assignments, attendance and leave.",
    Icon: Briefcase,
    accent: {
      icon: "bg-violet-50 text-violet-700",
      bar: "bg-violet-600",
      active: "border-violet-600",
    },
    enabled: true,
  },
  {
    key: "discipline",
    name: "Discipline",
    description: "Term discipline points, violations and recorded history.",
    Icon: ShieldAlert,
    accent: {
      icon: "bg-red-50 text-red-700",
      bar: "bg-red-600",
      active: "border-red-600",
    },
    enabled: true,
  },
  {
    key: "messaging",
    name: "Messaging",
    description: "SMS to the parents you choose, and what became of each one.",
    Icon: MessagesSquare,
    accent: {
      icon: "bg-teal-50 text-teal-700",
      bar: "bg-teal-600",
      active: "border-teal-600",
    },
    enabled: true,
  },
  {
    key: "permissions",
    name: "Permissions",
    description: "Permission for students to leave the school, and their return.",
    Icon: KeyRound,
    accent: {
      icon: "bg-amber-50 text-amber-700",
      bar: "bg-amber-600",
      active: "border-amber-600",
    },
    enabled: true,
  },
  {
    key: "studies",
    name: "Studies",
    description: "The subjects of each level, and every class's marks and results.",
    Icon: GraduationCap,
    accent: {
      icon: "bg-indigo-50 text-indigo-700",
      bar: "bg-indigo-600",
      active: "border-indigo-600",
    },
    enabled: true,
  },
  {
    key: "timetable",
    name: "Timetable",
    description: "Each section's bell schedule, each class's lessons, and each teacher's week.",
    Icon: CalendarClock,
    accent: {
      icon: "bg-sky-50 text-sky-700",
      bar: "bg-sky-600",
      active: "border-sky-600",
    },
    enabled: true,
  },
  {
    key: "attendance",
    name: "Attendance",
    description: "Daily attendance registers and absence tracking.",
    Icon: CalendarCheck,
    accent: {
      icon: "bg-green-50 text-green-700",
      bar: "bg-green-600",
      active: "border-green-600",
    },
    enabled: false,
  },
  {
    key: "reports",
    name: "Reports",
    description: "Generated reports across every school feature.",
    Icon: BarChart3,
    accent: {
      icon: "bg-cyan-50 text-cyan-700",
      bar: "bg-cyan-600",
      active: "border-cyan-600",
    },
    enabled: false,
  },
] as const;

/**
 * Per-user adjustments to how features are offered, worked out on the server
 * by `getFeatureNav` (`lib/navigation.ts`).
 */
export type FeatureNav = {
  hidden: FeatureKey[];
  /** Where an entry goes when that is not the feature's own page. */
  hrefs: Partial<Record<FeatureKey, string>>;
  /** Settings is not a feature: shown to administrators and System Monitors. */
  settings: boolean;
};

/** Features a System Monitor can switch off for a school. */
export const SWITCHABLE_FEATURES = FEATURES.filter((feature) => !feature.alwaysOn);

export function isSwitchableFeature(key: string): key is FeatureKey {
  return SWITCHABLE_FEATURES.some((feature) => feature.key === key);
}

export function featureHref(schoolId: string, key: FeatureKey) {
  return `/schools/${schoolId}/${key}`;
}

export function getFeature(key: FeatureKey): Feature {
  const feature = FEATURES.find((candidate) => candidate.key === key);

  if (!feature) {
    throw new Error(`Unknown feature: ${key}`);
  }

  return feature;
}
