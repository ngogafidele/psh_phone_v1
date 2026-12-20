/**
 * Demo seed.
 *
 * Creates three schools so that both the "multiple school cards" view and the
 * cross-school isolation check have something real to exercise. Only the demo
 * rows are removed on re-run — anything else in the database is left alone, so
 * this is safe to run repeatedly against a shared dev database.
 *
 * Run with: npx prisma db seed
 */

import bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";

import {
  academicYearBounds,
  academicYearStartYearFor,
  termContaining,
  termsFor,
} from "../lib/academic-year.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import {
  EmploymentType,
  Gender,
  LeaveStatus,
  LeaveType,
  ResidencyType,
  SchoolRole,
  SchoolSection,
  SchoolType,
  StaffAssignmentRole,
  StaffAttendanceStatus,
  StaffPosition,
  StaffStatus,
  StudentStatus,
  SystemRole,
  ViolationCategory,
} from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const DEMO_PASSWORD = "Password123!";

/** Deterministic PRNG so repeated seeds produce identical demo data. */
function makeRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(rng: () => number, items: readonly T[]): T =>
  items[Math.floor(rng() * items.length)]!;

const date = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** A date between two bounds, on a day-boundary, chosen deterministically. */
function dateBetween(rng: () => number, from: Date, to: Date) {
  const span = to.getTime() - from.getTime();
  const at = new Date(from.getTime() + Math.floor(rng() * Math.max(span, 1)));
  at.setUTCHours(0, 0, 0, 0);
  return at;
}

/**
 * The calendar, taken from the real one so the seed makes sense whenever it is
 * run: Rwandan school years start in September and are named across the two
 * calendar years they span.
 *
 * Two years are seeded. The current one is only a few weeks old if the seed is
 * run in September, which would leave nothing to look at — so the year before
 * it is seeded as completed history. That is also what makes term independence
 * and the per-term breakdown visible immediately.
 */
const SEED_TODAY = (() => {
  const now = new Date();
  return date(now.toISOString().slice(0, 10));
})();

const CURRENT_START_YEAR = academicYearStartYearFor(SEED_TODAY);
const PREVIOUS_START_YEAR = CURRENT_START_YEAR - 1;

const CURRENT_YEAR = academicYearBounds(CURRENT_START_YEAR);
const CURRENT_TERMS = termsFor(CURRENT_START_YEAR);
const PREVIOUS_YEAR = academicYearBounds(PREVIOUS_START_YEAR);
const PREVIOUS_TERMS = termsFor(PREVIOUS_START_YEAR);

/** The term in progress today; terms are contiguous, so there is always one. */
const CURRENT_TERM_SEQUENCE =
  termContaining(CURRENT_TERMS, SEED_TODAY)?.sequence ?? 1;

/** Attendance is seeded over this many recent working days, not the whole term. */
const ATTENDANCE_WORKING_DAYS = 20;

// Sample violations only — each school is expected to configure its own.
const VIOLATIONS = [
  { name: "Late to School", category: ViolationCategory.ATTENDANCE, defaultDeduction: 2, description: "Arrived after the morning assembly bell." },
  { name: "Uniform Violation", category: ViolationCategory.UNIFORM, defaultDeduction: 2, description: "Incomplete or incorrect school uniform." },
  { name: "Missing Homework", category: ViolationCategory.ACADEMIC, defaultDeduction: 1, description: "Assigned work not submitted by the deadline." },
  { name: "Disrespect", category: ViolationCategory.BEHAVIOR, defaultDeduction: 5, description: "Disrespectful conduct toward staff or fellow students." },
  { name: "Fighting", category: ViolationCategory.BEHAVIOR, defaultDeduction: 10, description: "Physical altercation on school grounds." },
  { name: "Bullying", category: ViolationCategory.BEHAVIOR, defaultDeduction: 10, description: "Repeated intimidation or harassment of another student." },
  { name: "Theft", category: ViolationCategory.PROPERTY, defaultDeduction: 15, description: "Taking property belonging to the school or another person." },
] as const;

const NOTES = [
  "Parent contacted by phone.",
  "Second occurrence this term.",
  "Student acknowledged the incident.",
  "Referred to the discipline committee.",
  "Written warning issued.",
  null,
  null,
] as const;

const MALE_NAMES = ["Emmanuel", "Jean", "Eric", "Patrick", "Olivier", "Fabrice", "Thierry", "Innocent", "Aime", "Gilbert", "Pascal", "Didier"] as const;
const FEMALE_NAMES = ["Immaculee", "Chantal", "Diane", "Solange", "Aurore", "Josiane", "Yvonne", "Clarisse", "Sandrine", "Peace", "Ange", "Nadine"] as const;
const MIDDLE_NAMES = ["Marie", "Jean", "Grace", "Divine", "Bosco", null, null, null] as const;
/** Village (umudugudu) names; these recur across many cells in Rwanda. */
const VILLAGES = ["Amahoro", "Ubumwe", "Urugwiro", "Ituze", "Intwari", "Umucyo", "Isangano", "Ubwiza"] as const;

const SURNAMES = ["Mukamana", "Uwase", "Niyonzima", "Habimana", "Ingabire", "Nshimiyimana", "Umutoni", "Bizimana", "Mutesi", "Rwigema", "Kayitesi", "Ndayisenga", "Gatete", "Iradukunda"] as const;

type ClassPlan = {
  name: string;
  level: string;
  section: SchoolSection | null;
  capacity: number;
  students: number;
};

/** Where a school's students live: a district, a sector and some of its cells. */
type Neighbourhood = { district: string; sector: string; cells: readonly string[] };

type SchoolPlan = {
  slug: string;
  name: string;
  type: SchoolType;
  residency: ResidencyType;
  location: string;
  admin: { name: string; email: string };
  staff: { name: string; email: string };
  studentPrefix: string;
  /** Forces every student to one gender (e.g. a girls-only school). */
  genderLock: Gender | null;
  /** Students' home addresses are drawn from these. Illustrative demo data. */
  neighbourhoods: Neighbourhood[];
  classes: ClassPlan[];
};

const SCHOOLS: SchoolPlan[] = [
  {
    slug: "kigali-heights-academy",
    name: "Kigali Heights Academy",
    type: SchoolType.PRIMARY_AND_SECONDARY,
    residency: ResidencyType.DAY_AND_BOARDING,
    location: "Gasabo, Kigali",
    admin: { name: "Beatrice Uwimana", email: "admin@kigaliheights.demo" },
    staff: { name: "Samuel Kagabo", email: "staff@kigaliheights.demo" },
    studentPrefix: "KHA",
    genderLock: null,
    neighbourhoods: [
      { district: "Gasabo", sector: "Kacyiru", cells: ["Kamatamu", "Kamutwa", "Kibaza"] },
      { district: "Gasabo", sector: "Remera", cells: ["Nyabisindu", "Nyarutarama", "Rukiri I"] },
      { district: "Gasabo", sector: "Kimihurura", cells: ["Kamukina", "Kimihurura", "Rugando"] },
    ],
    classes: [
      { name: "Primary 5 A", level: "Primary 5", section: SchoolSection.PRIMARY, capacity: 40, students: 6 },
      { name: "Primary 6 A", level: "Primary 6", section: SchoolSection.PRIMARY, capacity: 40, students: 6 },
      { name: "Senior 3 A", level: "Senior 3", section: SchoolSection.SECONDARY, capacity: 45, students: 5 },
      { name: "Senior 6 A", level: "Senior 6", section: SchoolSection.SECONDARY, capacity: 35, students: 5 },
      { name: "Senior 6 B", level: "Senior 6", section: SchoolSection.SECONDARY, capacity: 35, students: 4 },
    ],
  },
  {
    slug: "rwamagana-girls-school",
    name: "Rwamagana Girls School",
    type: SchoolType.SECONDARY,
    residency: ResidencyType.BOARDING,
    location: "Rwamagana, Eastern Province",
    admin: { name: "Josephine Mukandayisenga", email: "admin@rwamaganagirls.demo" },
    staff: { name: "Alphonse Rutayisire", email: "staff@rwamaganagirls.demo" },
    studentPrefix: "RGS",
    genderLock: Gender.FEMALE,
    // A boarding school: its students come from further afield.
    neighbourhoods: [
      { district: "Rwamagana", sector: "Kigabiro", cells: ["Cyanya", "Nyagasenyi", "Sovu"] },
      { district: "Kayonza", sector: "Mukarange", cells: ["Bwiza", "Nyagatovu"] },
      { district: "Gasabo", sector: "Kimironko", cells: ["Bibare", "Kibagabaga", "Nyagatovu"] },
    ],
    classes: [
      { name: "Senior 1 A", level: "Senior 1", section: null, capacity: 45, students: 5 },
      { name: "Senior 4 A", level: "Senior 4", section: null, capacity: 40, students: 5 },
      { name: "Senior 6 A", level: "Senior 6", section: null, capacity: 35, students: 4 },
    ],
  },
  {
    slug: "nyamirambo-primary-school",
    name: "Nyamirambo Primary School",
    type: SchoolType.PRIMARY,
    residency: ResidencyType.DAY,
    location: "Nyarugenge, Kigali",
    admin: { name: "Vincent Nkurunziza", email: "admin@nyamiramboprimary.demo" },
    staff: { name: "Esperance Mukamurenzi", email: "staff@nyamiramboprimary.demo" },
    studentPrefix: "NPS",
    genderLock: null,
    neighbourhoods: [
      { district: "Nyarugenge", sector: "Nyamirambo", cells: ["Cyivugiza", "Mumena", "Rugarama"] },
      { district: "Nyarugenge", sector: "Kimisagara", cells: ["Kamuhoza", "Katabaro", "Kimisagara"] },
    ],
    classes: [
      { name: "Primary 3 A", level: "Primary 3", section: null, capacity: 50, students: 5 },
      { name: "Primary 4 A", level: "Primary 4", section: null, capacity: 50, students: 4 },
      { name: "Primary 6 A", level: "Primary 6", section: null, capacity: 45, students: 4 },
    ],
  },
];

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

/**
 * Subjects by section. Each level has its own subjects, so every level of a
 * section gets its own copy of the set.
 */
const PRIMARY_SUBJECTS = [
  { name: "Mathematics", code: "MATH" },
  { name: "English", code: "ENG" },
  { name: "Kinyarwanda", code: "KIN" },
  { name: "Social Studies", code: "SST" },
  { name: "Elementary Science", code: "SCI" },
] as const;

const SECONDARY_SUBJECTS = [
  { name: "Mathematics", code: "MATH" },
  { name: "English", code: "ENG" },
  { name: "Biology", code: "BIO" },
  { name: "Chemistry", code: "CHEM" },
  { name: "Physics", code: "PHY" },
  { name: "History", code: "HIST" },
  { name: "Geography", code: "GEO" },
] as const;

/** Each level of the school's sections with that section's subject set. */
function subjectPlansFor(type: SchoolType) {
  const stages: { stage: string; subjects: readonly { name: string; code: string }[] }[] = [];
  if (type !== SchoolType.SECONDARY) stages.push({ stage: "Primary", subjects: PRIMARY_SUBJECTS });
  if (type !== SchoolType.PRIMARY) stages.push({ stage: "Senior", subjects: SECONDARY_SUBJECTS });

  return stages.flatMap(({ stage, subjects }) =>
    [1, 2, 3, 4, 5, 6].flatMap((n) => subjects.map((subject) => ({ ...subject, level: `${stage} ${n}` }))),
  );
}

/**
 * Staff for each school. The first entry is the head teacher; the rest are a
 * mix of teaching and non-teaching roles so the directory has something to
 * filter on.
 */
type StaffPlan = {
  // Kept apart here only to build the demo email; stored as one name.
  firstName: string;
  lastName: string;
  gender: Gender;
  position: StaffPosition;
  employmentType: EmploymentType;
  status: StaffStatus;
  department?: string;
  qualification?: string;
  /** Teaching staff get class and subject assignments. */
  teaches: boolean;
};

const STAFF_BY_SCHOOL: Record<string, StaffPlan[]> = {
  "kigali-heights-academy": [
    { firstName: "Célestin", lastName: "Habyarimana", gender: Gender.MALE, position: StaffPosition.HEAD_TEACHER, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, qualification: "MEd Educational Leadership", teaches: false },
    { firstName: "Agnès", lastName: "Uwamahoro", gender: Gender.FEMALE, position: StaffPosition.DEPUTY_HEAD, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, department: "Academics", qualification: "BEd Mathematics", teaches: true },
    { firstName: "Théoneste", lastName: "Karangwa", gender: Gender.MALE, position: StaffPosition.TEACHER, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, department: "Sciences", qualification: "BSc Chemistry", teaches: true },
    { firstName: "Béatrice", lastName: "Nyiranzeyimana", gender: Gender.FEMALE, position: StaffPosition.TEACHER, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, department: "Languages", qualification: "BA English", teaches: true },
    { firstName: "Emmanuel", lastName: "Sebahire", gender: Gender.MALE, position: StaffPosition.TEACHER, employmentType: EmploymentType.PART_TIME, status: StaffStatus.ACTIVE, department: "Humanities", qualification: "BA History", teaches: true },
    { firstName: "Jacqueline", lastName: "Mukandoli", gender: Gender.FEMALE, position: StaffPosition.TEACHER, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ON_LEAVE, department: "Primary", qualification: "Diploma in Primary Education", teaches: true },
    { firstName: "Damascène", lastName: "Rukundo", gender: Gender.MALE, position: StaffPosition.BURSAR, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, department: "Finance", qualification: "BCom Accounting", teaches: false },
    { firstName: "Espérance", lastName: "Nyirahabimana", gender: Gender.FEMALE, position: StaffPosition.LIBRARIAN, employmentType: EmploymentType.PART_TIME, status: StaffStatus.ACTIVE, department: "Library", teaches: false },
    { firstName: "Faustin", lastName: "Munyaneza", gender: Gender.MALE, position: StaffPosition.SUPPORT, employmentType: EmploymentType.CONTRACT, status: StaffStatus.ACTIVE, department: "Facilities", teaches: false },
    { firstName: "Léonille", lastName: "Mukarugwiza", gender: Gender.FEMALE, position: StaffPosition.COUNSELLOR, employmentType: EmploymentType.PART_TIME, status: StaffStatus.RESIGNED, department: "Student Welfare", teaches: false },
  ],
  "rwamagana-girls-school": [
    { firstName: "Consolée", lastName: "Mukandayisenga", gender: Gender.FEMALE, position: StaffPosition.HEAD_TEACHER, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, qualification: "MEd Management", teaches: false },
    { firstName: "Gaudence", lastName: "Umulisa", gender: Gender.FEMALE, position: StaffPosition.TEACHER, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, department: "Sciences", qualification: "BSc Biology", teaches: true },
    { firstName: "Vestine", lastName: "Nyiramana", gender: Gender.FEMALE, position: StaffPosition.TEACHER, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, department: "Mathematics", qualification: "BEd Mathematics", teaches: true },
    { firstName: "Protais", lastName: "Nsengimana", gender: Gender.MALE, position: StaffPosition.TEACHER, employmentType: EmploymentType.CONTRACT, status: StaffStatus.ACTIVE, department: "Languages", qualification: "BA English", teaches: true },
    { firstName: "Angélique", lastName: "Uwera", gender: Gender.FEMALE, position: StaffPosition.ADMINISTRATOR, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, department: "Administration", teaches: false },
    { firstName: "Séraphine", lastName: "Mukamugema", gender: Gender.FEMALE, position: StaffPosition.SUPPORT, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, department: "Boarding", teaches: false },
  ],
  "nyamirambo-primary-school": [
    { firstName: "Anastase", lastName: "Bizimungu", gender: Gender.MALE, position: StaffPosition.HEAD_TEACHER, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, qualification: "BEd Primary Education", teaches: false },
    { firstName: "Donatha", lastName: "Nyirahirwa", gender: Gender.FEMALE, position: StaffPosition.TEACHER, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, department: "Lower Primary", qualification: "Diploma in Primary Education", teaches: true },
    { firstName: "Straton", lastName: "Ntawukuriryayo", gender: Gender.MALE, position: StaffPosition.TEACHER, employmentType: EmploymentType.FULL_TIME, status: StaffStatus.ACTIVE, department: "Upper Primary", qualification: "BEd Primary Education", teaches: true },
    { firstName: "Médiatrice", lastName: "Umuhoza", gender: Gender.FEMALE, position: StaffPosition.TEACHER, employmentType: EmploymentType.PART_TIME, status: StaffStatus.ACTIVE, department: "Upper Primary", qualification: "Diploma in Education", teaches: true },
    { firstName: "Vénuste", lastName: "Hakizimana", gender: Gender.MALE, position: StaffPosition.SUPPORT, employmentType: EmploymentType.CONTRACT, status: StaffStatus.ACTIVE, department: "Facilities", teaches: false },
  ],
};

const LEAVE_REASONS = [
  "Family commitment.",
  "Medical appointment.",
  "Professional development workshop.",
  "Bereavement in the family.",
  "Annual holiday.",
] as const;

const ATTENDANCE_NOTES = [
  "Covered by the deputy head.",
  "Called ahead to notify the office.",
  "Traffic on the Kigali road.",
  null,
  null,
  null,
] as const;

const MONITOR = { name: "Claudine Ineza", email: "monitor@sms.demo" };

const DEMO_SLUGS = SCHOOLS.map((s) => s.slug);
const DEMO_EMAILS = [
  MONITOR.email,
  ...SCHOOLS.flatMap((s) => [s.admin.email, s.staff.email]),
];

/**
 * Removes previously seeded demo rows in dependency order. Explicit ordering is
 * used rather than relying on ON DELETE CASCADE from School, because the
 * DisciplineRecord -> Violation and -> Term foreign keys are RESTRICT and could
 * otherwise fire mid-cascade.
 */
async function clearDemoData() {
  const schools = await prisma.school.findMany({
    where: { slug: { in: DEMO_SLUGS } },
    select: { id: true },
  });
  const schoolIds = schools.map((s) => s.id);

  if (schoolIds.length > 0) {
    const where = { where: { schoolId: { in: schoolIds } } };
    await prisma.disciplineRecord.deleteMany(where);
    // Mark sheets (with their tests and marks) hold RESTRICT references to
    // Subject and to the users who entered them, so they go first.
    await prisma.markSheet.deleteMany(where);
    await prisma.studentClassEnrollment.deleteMany(where);
    await prisma.student.deleteMany(where);
    // Staff rows come out before classes, terms and years: attendance holds a
    // RESTRICT reference to Term and assignments hold one to Subject, so a
    // cascade from School could fire them in the wrong order.
    await prisma.staffAttendanceRecord.deleteMany(where);
    await prisma.staffLeaveRequest.deleteMany(where);
    await prisma.staffAssignment.deleteMany(where);
    // Subject teachers are RESTRICT from Subject too.
    await prisma.subjectTeacher.deleteMany(where);
    await prisma.subject.deleteMany(where);
    await prisma.staffMember.deleteMany(where);
    await prisma.physicalClass.deleteMany(where);
    await prisma.term.deleteMany(where);
    await prisma.academicYear.deleteMany(where);
    await prisma.violation.deleteMany(where);
    await prisma.schoolMembership.deleteMany(where);
    await prisma.school.deleteMany({ where: { id: { in: schoolIds } } });
  }

  await prisma.user.deleteMany({ where: { email: { in: DEMO_EMAILS } } });
}

async function seedSchool(plan: SchoolPlan, passwordHash: string, index: number) {
  const rng = makeRandom(1000 + index * 97);

  const school = await prisma.school.create({
    data: {
      name: plan.name,
      slug: plan.slug,
      type: plan.type,
      residency: plan.residency,
      location: plan.location,
      studentNumberPrefix: plan.studentPrefix,
      isActive: true,
    },
  });

  const [admin, staff] = await Promise.all([
    prisma.user.create({
      data: { name: plan.admin.name, email: plan.admin.email, passwordHash, systemRole: SystemRole.USER },
    }),
    prisma.user.create({
      data: { name: plan.staff.name, email: plan.staff.email, passwordHash, systemRole: SystemRole.USER },
    }),
  ]);

  await prisma.schoolMembership.createMany({
    data: [
      { userId: admin.id, schoolId: school.id, role: SchoolRole.SCHOOL_ADMIN },
      { userId: staff.id, schoolId: school.id, role: SchoolRole.STAFF },
    ],
  });

  // The completed year first, so the school has history behind it.
  const previousYear = await prisma.academicYear.create({
    data: { schoolId: school.id, ...PREVIOUS_YEAR, isCurrent: false },
  });

  const previousTerms = [];
  for (const term of PREVIOUS_TERMS) {
    previousTerms.push(
      await prisma.term.create({
        data: {
          schoolId: school.id,
          academicYearId: previousYear.id,
          ...term,
          isCurrent: false,
        },
      }),
    );
  }

  const academicYear = await prisma.academicYear.create({
    data: { schoolId: school.id, ...CURRENT_YEAR, isCurrent: true },
  });

  const terms = [];
  for (const term of CURRENT_TERMS) {
    terms.push(
      await prisma.term.create({
        data: {
          schoolId: school.id,
          academicYearId: academicYear.id,
          ...term,
          isCurrent: term.sequence === CURRENT_TERM_SEQUENCE,
        },
      }),
    );
  }

  const violations = [];
  for (const violation of VIOLATIONS) {
    violations.push(
      await prisma.violation.create({
        data: { schoolId: school.id, ...violation, isActive: true },
      }),
    );
  }

  let studentCounter = 0;
  const studentIds: string[] = [];
  const createdClasses: { id: string; name: string; level: string }[] = [];

  for (const classPlan of plan.classes) {
    const physicalClass = await prisma.physicalClass.create({
      data: {
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: classPlan.name,
        level: classPlan.level,
        section: plan.type === SchoolType.PRIMARY_AND_SECONDARY ? classPlan.section : null,
        capacity: classPlan.capacity,
      },
    });

    createdClasses.push({ id: physicalClass.id, name: physicalClass.name, level: physicalClass.level });

    for (let i = 0; i < classPlan.students; i++) {
      studentCounter += 1;
      const gender = plan.genderLock ?? (rng() < 0.5 ? Gender.MALE : Gender.FEMALE);
      const firstName = pick(rng, gender === Gender.MALE ? MALE_NAMES : FEMALE_NAMES);
      const lastName = pick(rng, SURNAMES);
      const parent1Name = `${lastName} ${pick(rng, rng() < 0.5 ? MALE_NAMES : FEMALE_NAMES)}`;
      const home = pick(rng, plan.neighbourhoods);

      // Roughly age-appropriate: Primary 3 ≈ 9 years old, Senior 6 ≈ 18.
      const gradeNumber = Number(classPlan.level.replace(/\D/g, "")) || 4;
      const age = classPlan.level.startsWith("Primary") ? 6 + gradeNumber : 12 + gradeNumber;
      const birthYear = CURRENT_START_YEAR - age;

      const student = await prisma.student.create({
        data: {
          schoolId: school.id,
          studentNumber: `${plan.studentPrefix}${CURRENT_START_YEAR}${String(studentCounter).padStart(4, "0")}`,
          // Surname first, as the school writes it; the middle name may be absent.
          name: [lastName, firstName, pick(rng, MIDDLE_NAMES)].filter(Boolean).join(" "),
          gender,
          dateOfBirth: dateBetween(rng, date(`${birthYear}-01-01`), date(`${birthYear}-12-28`)),
          admissionDate: dateBetween(
            rng,
            CURRENT_YEAR.startDate,
            new Date(CURRENT_YEAR.startDate.getTime() + 21 * 86_400_000),
          ),
          status: StudentStatus.ACTIVE,
          parent1Name,
          parent1Phone: `+2507${String(20000000 + Math.floor(rng() * 9999999)).slice(0, 8)}`,
          district: home.district,
          sector: home.sector,
          cell: pick(rng, home.cells),
          village: pick(rng, VILLAGES),
          // About half have a second parent on record.
          ...(rng() < 0.5
            ? {
                parent2Name: `${lastName} ${pick(rng, rng() < 0.5 ? MALE_NAMES : FEMALE_NAMES)}`,
                parent2Phone: `+2507${String(20000000 + Math.floor(rng() * 9999999)).slice(0, 8)}`,
              }
            : {}),
        },
      });

      studentIds.push(student.id);

      await prisma.studentClassEnrollment.create({
        data: {
          schoolId: school.id,
          studentId: student.id,
          classId: physicalClass.id,
          academicYearId: academicYear.id,
          isActive: true,
          enrolledAt: CURRENT_YEAR.startDate,
        },
      });
    }
  }

  // Discipline history: about half the students pick up records. Drawn from the
  // completed year's three terms plus the term in progress, so per-term
  // independence is visible even when the current year is only weeks old.
  // Future terms are excluded — nothing can have happened in them yet.
  const recordableTerms = [
    ...previousTerms,
    ...terms.filter((term) => term.startDate <= SEED_TODAY),
  ];

  let recordCount = 0;
  for (const studentId of studentIds) {
    if (rng() < 0.45) continue;

    const howMany = 1 + Math.floor(rng() * 4);
    for (let i = 0; i < howMany; i++) {
      const term = pick(rng, recordableTerms);
      const violation = pick(rng, violations);
      const upperBound = term.endDate > SEED_TODAY ? SEED_TODAY : term.endDate;

      await prisma.disciplineRecord.create({
        data: {
          schoolId: school.id,
          studentId,
          violationId: violation.id,
          termId: term.id,
          recordedById: rng() < 0.6 ? staff.id : admin.id,
          // Copied from the violation at record time, never read back from it.
          pointsDeducted: violation.defaultDeduction,
          occurredAt: dateBetween(rng, term.startDate, upperBound),
          notes: pick(rng, NOTES),
        },
      });
      recordCount += 1;
    }
  }

  // -------------------------------------------------------------------------
  // Staff, subjects, assignments, attendance and leave
  // -------------------------------------------------------------------------

  const subjectPlans = subjectPlansFor(plan.type);

  await prisma.subject.createMany({
    data: subjectPlans.map((subjectPlan) => ({
      schoolId: school.id,
      level: subjectPlan.level,
      name: subjectPlan.name,
      code: subjectPlan.code,
      // Every demo subject is out of 100 per term; a school sets its own.
      maxMarks: 100,
      isActive: true,
    })),
  });
  const subjects = await prisma.subject.findMany({
    where: { schoolId: school.id },
    orderBy: [{ level: "asc" }, { name: "asc" }],
  });

  const staffPlans = STAFF_BY_SCHOOL[plan.slug] ?? [];
  const staffMembers = [];
  let staffCounter = 0;

  for (const staffPlan of staffPlans) {
    staffCounter += 1;

    const hireYear = 2018 + Math.floor(rng() * 8);

    staffMembers.push(
      await prisma.staffMember.create({
        data: {
          schoolId: school.id,
          staffNumber: `${plan.studentPrefix}-STF-${String(staffCounter).padStart(4, "0")}`,
          name: `${staffPlan.lastName} ${staffPlan.firstName}`,
          gender: staffPlan.gender,
          position: staffPlan.position,
          employmentType: staffPlan.employmentType,
          status: staffPlan.status,
          department: staffPlan.department ?? null,
          qualification: staffPlan.qualification ?? null,
          dateOfBirth: dateBetween(rng, date("1975-01-01"), date("1998-12-28")),
          hireDate: dateBetween(
            rng,
            date(`${hireYear}-01-10`),
            date(`${hireYear}-11-20`),
          ),
          phone: `+2507${String(20000000 + Math.floor(rng() * 9999999)).slice(0, 8)}`,
          email: `${staffPlan.firstName.toLowerCase().replace(/[^a-z]/g, "")}.${staffPlan.lastName.toLowerCase().replace(/[^a-z]/g, "")}@${plan.slug.split("-")[0]}.demo`,
        },
      }),
    );
  }

  // Each teaching member gets one class-teacher post where a class is free,
  // plus a couple of subject posts.
  const teachers = staffMembers.filter((member, index) => staffPlans[index]!.teaches);
  let assignmentCount = 0;
  const classTeacherTaken = new Set<string>();

  for (const [index, teacher] of teachers.entries()) {
    const homeroom = createdClasses[index % createdClasses.length]!;

    if (!classTeacherTaken.has(homeroom.id)) {
      classTeacherTaken.add(homeroom.id);
      await prisma.staffAssignment.create({
        data: {
          schoolId: school.id,
          staffMemberId: teacher.id,
          classId: homeroom.id,
          academicYearId: academicYear.id,
          role: StaffAssignmentRole.CLASS_TEACHER,
          isActive: true,
        },
      });
      assignmentCount += 1;
    }

    const subjectCount = 1 + Math.floor(rng() * 2);
    const used = new Set<string>();

    for (let i = 0; i < subjectCount; i++) {
      // A subject of the class's own level: each level has its own subjects.
      const target = pick(rng, createdClasses);
      const atLevel = subjects.filter((subject) => subject.level === target.level);
      if (atLevel.length === 0) continue;
      const subject = pick(rng, atLevel);
      const key = `${subject.id}:${target.id}`;

      if (used.has(key)) continue;
      used.add(key);

      await prisma.staffAssignment.create({
        data: {
          schoolId: school.id,
          staffMemberId: teacher.id,
          classId: target.id,
          academicYearId: academicYear.id,
          // The mirror column always matches schoolId — a CHECK constraint
          // enforces it, so the subject can be a real composite foreign key.
          subjectId: subject.id,
          subjectSchoolId: school.id,
          role: StaffAssignmentRole.SUBJECT_TEACHER,
          isActive: true,
        },
      });
      assignmentCount += 1;
    }
  }

  // Attendance across the working days of the current term so far.
  const currentTerm = terms.find(
    (term) => term.sequence === CURRENT_TERM_SEQUENCE,
  )!;

  let attendanceCount = 0;
  const allWorkingDays: Date[] = [];

  for (
    let day = new Date(currentTerm.startDate);
    day <= SEED_TODAY;
    day.setUTCDate(day.getUTCDate() + 1)
  ) {
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6) {
      allWorkingDays.push(new Date(day));
    }
  }

  // Only the most recent stretch: seeding a whole term late in the year would
  // mean months of rows per staff member for no extra demonstrative value.
  const workingDays = allWorkingDays.slice(-ATTENDANCE_WORKING_DAYS);

  for (const member of staffMembers) {
    if (member.status === StaffStatus.RESIGNED) continue;

    for (const day of workingDays) {
      const roll = rng();
      const status =
        member.status === StaffStatus.ON_LEAVE && roll < 0.8
          ? StaffAttendanceStatus.ON_LEAVE
          : roll < 0.82
            ? StaffAttendanceStatus.PRESENT
            : roll < 0.9
              ? StaffAttendanceStatus.LATE
              : roll < 0.95
                ? StaffAttendanceStatus.ABSENT
                : StaffAttendanceStatus.EXCUSED;

      await prisma.staffAttendanceRecord.create({
        data: {
          schoolId: school.id,
          staffMemberId: member.id,
          termId: currentTerm.id,
          date: day,
          status,
          minutesLate:
            status === StaffAttendanceStatus.LATE
              ? 5 + Math.floor(rng() * 40)
              : null,
          notes:
            status === StaffAttendanceStatus.PRESENT
              ? null
              : pick(rng, ATTENDANCE_NOTES),
          recordedById: rng() < 0.6 ? admin.id : staff.id,
        },
      });
      attendanceCount += 1;
    }
  }

  // A handful of leave requests in each state.
  //
  // The first request at every school is forced to PENDING: leaving the whole
  // distribution to chance produced a seed with no pending requests at all,
  // which made the approve/reject flow impossible to demonstrate.
  let leaveCount = 0;
  const leaveTypes = Object.values(LeaveType);

  const leaveMembers = staffMembers.filter(() => rng() >= 0.55);

  if (leaveMembers.length === 0 && staffMembers.length > 0) {
    leaveMembers.push(staffMembers[0]!);
  }

  for (const [leaveIndex, member] of leaveMembers.entries()) {
    const start = dateBetween(rng, currentTerm.startDate, SEED_TODAY);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + Math.floor(rng() * 5));

    const roll = rng();
    const status =
      leaveIndex === 0
        ? LeaveStatus.PENDING
        : roll < 0.45
          ? LeaveStatus.APPROVED
          : roll < 0.7
            ? LeaveStatus.PENDING
            : roll < 0.88
              ? LeaveStatus.REJECTED
              : LeaveStatus.CANCELLED;

    const decided =
      status === LeaveStatus.APPROVED || status === LeaveStatus.REJECTED;

    await prisma.staffLeaveRequest.create({
      data: {
        schoolId: school.id,
        staffMemberId: member.id,
        type: pick(rng, leaveTypes),
        status,
        startDate: start,
        endDate: end,
        reason: pick(rng, LEAVE_REASONS),
        requestedById: staff.id,
        decidedById: decided ? admin.id : null,
        decidedAt: decided ? new Date(start.getTime() - 86_400_000) : null,
        decisionNote: decided
          ? status === LeaveStatus.APPROVED
            ? "Approved — cover arranged."
            : "Declined — clashes with examinations."
          : null,
      },
    });
    leaveCount += 1;
  }

  return {
    school,
    students: studentIds.length,
    records: recordCount,
    staff: staffMembers.length,
    subjects: subjects.length,
    assignments: assignmentCount,
    attendance: attendanceCount,
    leave: leaveCount,
  };
}

async function main() {
  console.log("Clearing previously seeded demo data...");
  await clearDemoData();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  await prisma.user.create({
    data: {
      name: MONITOR.name,
      email: MONITOR.email,
      passwordHash,
      systemRole: SystemRole.SYSTEM_MONITOR,
    },
  });

  const summaries = [];
  for (const [index, plan] of SCHOOLS.entries()) {
    summaries.push(await seedSchool(plan, passwordHash, index));
  }

  console.log("\nSeeded:");
  for (const summary of summaries) {
    console.log(`  ${summary.school.name}`);
    console.log(
      `    ${summary.students} students · ${summary.records} discipline records`,
    );
    console.log(
      `    ${summary.staff} staff · ${summary.subjects} subjects · ${summary.assignments} assignments · ${summary.attendance} attendance · ${summary.leave} leave`,
    );
  }

  console.log(`\nAll demo accounts use the password: ${DEMO_PASSWORD}`);
  console.log(`  System Monitor     ${MONITOR.email}`);
  for (const plan of SCHOOLS) {
    console.log(`  Admin (${plan.name})`.padEnd(45) + plan.admin.email);
    console.log(`  Staff (${plan.name})`.padEnd(45) + plan.staff.email);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
