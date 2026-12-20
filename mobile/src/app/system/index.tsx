import { router } from "expo-router";

import { SYSTEM } from "../../api/school";
import { useSession } from "../../auth/session";
import { fmtDateTime, fmtNumber } from "../../lib/format";
import { showIssuedLink } from "../../school/links";
import { Button } from "../../ui/components";
import { confirmAction, FormModal, useForms, type Values } from "../../ui/forms";
import { Badge, Body, Downloads, Row, Section, Stat, StatGrid, ViewScreen } from "../../ui/kit";

type School = {
  id: string;
  name: string;
  slug: string;
  category: "GENERAL_EDUCATION" | "TVET";
  type: string;
  hasNursery: boolean;
  residency: string;
  location: string | null;
  isActive: boolean;
  studentCount: number;
  userCount: number;
  switchedOff: string[];
};
type CreditRequest = {
  id: string;
  requestedQuantity: number;
  note: string | null;
  status: string;
  approvedQuantity: number | null;
  decisionNote: string | null;
  createdAt: string;
  decidedAt: string | null;
  requestedBy: { name: string } | null;
  decidedBy: { name: string } | null;
  school: { id: string; name: string };
  schoolBalance?: number;
};
type Account = { id: string; name: string; email: string | null; username: string | null; phone: string | null; isActive: boolean; mustChangePassword: boolean };
type Data = {
  currentUserId: string;
  schools: School[];
  totals: { schools: number; activeSchools: number; students: number };
  creditRequests: { pending: CreditRequest[]; decided: CreditRequest[] };
  wallets: { granted: number; used: number; balance: number };
  allocatable: { id: string; name: string; balance: number }[];
  administrators: { membershipId: string; school: { id: string; name: string }; user: Account; membershipActive: boolean }[];
  monitors: Account[];
  accountLinks: { rows: { id: string; userId: string; userName: string; account: string; purpose: string; issuedByName: string; expiresAt: string; expired: boolean }[]; truncated: boolean };
  smsProvider: { active: string; configured: string[]; lastSwitch: { provider: string; by: string; at: string } | null };
  features: { key: string; label: string }[];
};

const RESIDENCY = [
  { value: "DAY", label: "Day" },
  { value: "BOARDING", label: "Boarding" },
  { value: "DAY_AND_BOARDING", label: "Day and boarding" },
];
const PROVIDER_LABEL: Record<string, string> = { LOG: "Test log (nothing sent)", SWIFTQOM: "Swiftqom", PINDO: "Pindo" };

function classification(values: Values) {
  return { category: values.category, hasNursery: values.hasNursery, hasPrimary: values.hasPrimary, hasSecondary: values.hasSecondary };
}

/** The System Monitor's home: every school, SMS credit, accounts, and the way to finances, invoices and Help. */
export default function SystemHome() {
  const { state, chooseSchool } = useSession();
  const forms = useForms();

  return (
    <ViewScreen<Data> area={SYSTEM} view="overview" title="All schools">
      {(data, reload) => {
        const classFields = [
          { name: "category", label: "Kind", kind: "select" as const, options: [{ value: "GENERAL_EDUCATION", label: "General Education" }, { value: "TVET", label: "TVET" }] },
          { name: "hasNursery", label: "Nursery", kind: "toggle" as const },
          { name: "hasPrimary", label: "Primary", kind: "toggle" as const },
          { name: "hasSecondary", label: "Secondary", kind: "toggle" as const, hint: "At TVET, the RTQF levels." },
        ];

        function openSchool(school: School) {
          forms.open({
            title: school.name,
            action: "schools.setFeatures",
            intro: (
              <>
                <Body muted>
                  {fmtNumber(school.studentCount)} students · {fmtNumber(school.userCount)} accounts · {school.location ?? ""}
                </Body>
                <Button
                  label="Open this school"
                  onPress={async () => {
                    forms.close();
                    await chooseSchool(school.id);
                    router.replace("/today");
                  }}
                />
                <Button
                  label="Change its kind and sections"
                  variant="secondary"
                  onPress={() => {
                    forms.close();
                    forms.open({
                      title: `Classify ${school.name}`,
                      action: "schools.setClassification",
                      fields: classFields,
                      initial: {
                        category: school.category,
                        hasNursery: school.hasNursery,
                        hasPrimary: school.type.includes("PRIMARY"),
                        hasSecondary: school.type.includes("SECONDARY") || school.category === "TVET",
                      },
                      prepare: (values) => ({ fields: { schoolId: school.id, ...classification(values) } as Record<string, string | boolean> }),
                      success: "Classification saved.",
                      onDone: reload,
                      onRefused: (result, sent) => {
                        const confirm = result.confirm as { schoolName: string; impact: Record<string, number>; impactKey: string } | undefined;
                        if (!confirm) return false;
                        const lines = Object.entries(confirm.impact).filter(([, n]) => typeof n === "number" && n > 0).map(([key, n]) => `${key}: ${n}`);
                        setTimeout(() =>
                          forms.open({
                            title: `Reclassify ${confirm.schoolName}?`,
                            action: "schools.setClassification",
                            danger: true,
                            intro: <Body>{`${result.error ?? ""}\n\nThis deletes ${lines.join(", ")}. Type the school's name, ${confirm.schoolName}, to go ahead.`}</Body>,
                            fields: [{ name: "confirmName", label: "School name", kind: "text" }],
                            prepare: (values) => ({ fields: { ...sent, confirmName: String(values.confirmName ?? ""), confirmedImpact: confirm.impactKey } }),
                            submitLabel: "Reclassify",
                            success: "Classification saved.",
                            onDone: reload,
                          }),
                        );
                        return true;
                      },
                    });
                  }}
                />
                <Body muted>Untick a feature to switch it off for this school.</Body>
              </>
            ),
            fields: [{ name: "on", label: "Features", kind: "multiselect", options: data.features.map((f) => ({ value: f.key, label: f.label })) }],
            initial: { on: data.features.map((f) => f.key).filter((key) => !school.switchedOff.includes(key)) },
            prepare: (values) => {
              const on = (values.on as string[]) ?? [];
              return { fields: { schoolId: school.id, off: data.features.map((f) => f.key).filter((key) => !on.includes(key)) } };
            },
            submitLabel: "Save features",
            success: "Features saved.",
            onDone: reload,
          });
        }

        return (
          <>
            <StatGrid>
              <Stat label="Schools" value={fmtNumber(data.totals.schools)} hint={`${fmtNumber(data.totals.activeSchools)} active`} />
              <Stat label="Students" value={fmtNumber(data.totals.students)} />
              <Stat label="Unused SMS granted" value={fmtNumber(data.wallets.balance)} />
            </StatGrid>

            <Section title="Prime School Hub">
              <Row title="Finances" lines={["Costs, revenue and budgets"]} href="/system/finances" />
              <Row title="Invoices" lines={["Bill schools and mark payments"]} href="/system/invoices" />
              <Row title="Help inbox" lines={["Schools' messages to the team"]} href="/system/support" />
              {state.status === "signedIn" && state.school ? <Row title={`Back to ${state.school.name}`} href="/today" /> : null}
            </Section>

            <Section
              title="Schools"
              action={
                <Button
                  label="Create school"
                  variant="secondary"
                  onPress={() =>
                    forms.open({
                      title: "Create school",
                      action: "schools.create",
                      fields: [
                        { name: "name", label: "School name", kind: "text" },
                        { name: "slug", label: "Web address name", kind: "text", hint: "Lower-case letters, digits and hyphens, e.g. green-hills." },
                        { name: "location", label: "Location", kind: "text" },
                        { name: "studentNumberPrefix", label: "Student number letters", kind: "text", hint: "Two to five capital letters, e.g. GHA." },
                        ...classFields,
                        { name: "residency", label: "Boarding", kind: "select", options: RESIDENCY },
                        { name: "adminName", label: "Administrator's name", kind: "text" },
                        { name: "adminEmail", label: "Administrator's email", kind: "email" },
                        { name: "adminPhone", label: "Administrator's phone", kind: "phone", hint: "Give an email or a phone for the setup link." },
                      ],
                      initial: { category: "GENERAL_EDUCATION", hasPrimary: true, residency: "DAY" },
                      onDone: (result) => {
                        void reload();
                        showIssuedLink(`${String(result.schoolName)} created`, result.setupLink as never, result.delivery as never);
                      },
                    })
                  }
                />
              }
            >
              {data.schools.map((school) => (
                <Row
                  key={school.id}
                  muted={!school.isActive}
                  title={school.name}
                  lines={[`${school.category === "TVET" ? "TVET" : "General Education"} · ${fmtNumber(school.studentCount)} students`, school.switchedOff.length ? `Switched off: ${school.switchedOff.join(", ")}` : null]}
                  onPress={() => openSchool(school)}
                />
              ))}
            </Section>

            <Section title="SMS credit requests">
              {data.creditRequests.pending.length === 0 ? <Body muted>No requests waiting.</Body> : null}
              {data.creditRequests.pending.map((request) => (
                <Row
                  key={request.id}
                  title={`${request.school.name}: ${fmtNumber(request.requestedQuantity)} SMS`}
                  lines={[`${request.requestedBy?.name ?? ""} · ${fmtDateTime(request.createdAt)}`, request.note, `Balance now ${fmtNumber(request.schoolBalance ?? 0)}`]}
                  right={<Badge tone="warning">Waiting</Badge>}
                  onPress={() =>
                    forms.open({
                      title: `${request.school.name}'s request`,
                      action: "sms.decideRequest",
                      fields: [
                        { name: "decision", label: "Decision", kind: "select", options: [{ value: "approve", label: "Approve" }, { value: "reject", label: "Decline" }] },
                        { name: "approvedQuantity", label: "SMS to grant", kind: "number", hint: "When approving; it can be less than asked." },
                        { name: "decisionNote", label: "Note to the school", kind: "multiline" },
                      ],
                      initial: { decision: "approve", approvedQuantity: String(request.requestedQuantity) },
                      prepare: (values) => ({ fields: { ...values, requestId: request.id, ...(values.decision === "reject" ? { approvedQuantity: undefined } : {}) } }),
                      onDone: reload,
                    })
                  }
                />
              ))}
              {data.creditRequests.decided.slice(0, 5).map((request) => (
                <Row key={request.id} muted title={`${request.school.name}: ${fmtNumber(request.approvedQuantity ?? request.requestedQuantity)} SMS`} lines={[`${request.status.toLowerCase()}${request.decidedBy ? ` by ${request.decidedBy.name}` : ""} · ${fmtDateTime(request.decidedAt)}`]} />
              ))}
              {(["give", "reduce"] as const).map((mode) => (
                <Button
                  key={mode}
                  label={mode === "give" ? "Give SMS to a school" : "Take SMS back"}
                  variant="secondary"
                  onPress={() =>
                    forms.open({
                      title: mode === "give" ? "Give SMS credit" : "Take SMS credit back",
                      action: mode === "give" ? "sms.allocate" : "sms.reduce",
                      fields: [
                        { name: "schoolId", label: "School", kind: "select", options: data.allocatable.map((s) => ({ value: s.id, label: s.name, hint: `Balance ${fmtNumber(s.balance)}` })) },
                        { name: "quantity", label: "SMS", kind: "number" },
                        ...(mode === "reduce" ? [{ name: "note", label: "Why", kind: "text" as const }] : []),
                      ],
                      initial: { schoolId: data.allocatable[0]?.id ?? "" },
                      onDone: reload,
                    })
                  }
                />
              ))}
            </Section>

            <Section title="SMS provider" sub={data.smsProvider.lastSwitch ? `Changed by ${data.smsProvider.lastSwitch.by}, ${fmtDateTime(data.smsProvider.lastSwitch.at)}` : undefined}>
              {["LOG", ...data.smsProvider.configured.filter((p) => p !== "LOG")].map((provider) => (
                <Row
                  key={provider}
                  title={PROVIDER_LABEL[provider] ?? provider}
                  right={data.smsProvider.active === provider ? <Badge tone="success">Sending</Badge> : undefined}
                  onPress={
                    data.smsProvider.active === provider
                      ? undefined
                      : () =>
                          confirmAction(SYSTEM, {
                            title: `Send through ${PROVIDER_LABEL[provider] ?? provider}?`,
                            message: provider === "LOG" ? "Messages stop going out; they are only logged." : "Every school's messages go out through it from now on.",
                            confirm: "Switch",
                            action: "sms.setProvider",
                            args: { provider },
                            onDone: reload,
                          })
                  }
                />
              ))}
            </Section>

            <Section title="School administrators">
              {data.administrators.map((admin) => (
                <Row
                  key={admin.membershipId}
                  muted={!admin.membershipActive || !admin.user.isActive}
                  title={admin.user.name}
                  lines={[admin.school.name, admin.user.email ?? admin.user.username ?? admin.user.phone ?? "", admin.user.mustChangePassword ? "Has not set a password yet" : null]}
                  onPress={() =>
                    confirmAction(SYSTEM, {
                      title: `Reset ${admin.user.name}'s password?`,
                      message: "Their password stops working at once and a reset link goes to them.",
                      confirm: "Reset password",
                      action: "accounts.resetAdminPassword",
                      args: { schoolId: admin.school.id, userId: admin.user.id },
                      onDone: (result) => showIssuedLink("Password reset", result.link as never, result.delivery as never),
                    })
                  }
                />
              ))}
            </Section>

            <Section
              title="System Monitors"
              action={
                <Button
                  label="Add monitor"
                  variant="secondary"
                  onPress={() =>
                    forms.open({
                      title: "Add a System Monitor",
                      action: "accounts.addMonitor",
                      intro: <Body muted>A System Monitor sees every school and everything in it.</Body>,
                      fields: [
                        { name: "name", label: "Name", kind: "text" },
                        { name: "email", label: "Email", kind: "email" },
                      ],
                      onDone: (result) => {
                        void reload();
                        if (result.setupLink) showIssuedLink(`${String(result.name)} added`, result.setupLink as never, result.delivery as never);
                      },
                    })
                  }
                />
              }
            >
              {data.monitors.map((monitor) => (
                <Row
                  key={monitor.id}
                  muted={!monitor.isActive}
                  title={`${monitor.name}${monitor.id === data.currentUserId ? " (you)" : ""}`}
                  lines={[monitor.email ?? "", monitor.isActive ? null : "Switched off"]}
                  onPress={
                    monitor.id === data.currentUserId
                      ? undefined
                      : () =>
                          forms.open({
                            title: monitor.name,
                            action: "accounts.resetMonitorPassword",
                            args: { userId: monitor.id },
                            fields: [],
                            submitLabel: "Reset password",
                            intro: (
                              <Button
                                label={monitor.isActive ? "Switch this account off" : "Switch it back on"}
                                variant={monitor.isActive ? "danger" : "secondary"}
                                onPress={() => {
                                  forms.close();
                                  confirmAction(SYSTEM, {
                                    title: monitor.isActive ? `Switch ${monitor.name} off?` : `Switch ${monitor.name} on?`,
                                    message: monitor.isActive ? "They are signed out and can no longer sign in." : "They can sign in again.",
                                    confirm: monitor.isActive ? "Switch off" : "Switch on",
                                    danger: monitor.isActive,
                                    action: "accounts.setMonitorActive",
                                    args: { userId: monitor.id, active: !monitor.isActive },
                                    onDone: reload,
                                  });
                                }}
                              />
                            ),
                            onDone: (result) => showIssuedLink("Password reset", result.link as never, result.delivery as never),
                          })
                  }
                />
              ))}
            </Section>

            <Section title="Open account links" sub="Setup and reset links not used yet.">
              {data.accountLinks.rows.length === 0 ? <Body muted>None open.</Body> : null}
              {data.accountLinks.rows.map((link) => (
                <Row
                  key={link.id}
                  title={link.userName}
                  lines={[`${link.purpose === "SETUP" ? "Setup" : "Reset"} link to ${link.account}`, `${link.expired ? "Expired" : "Works until"} ${fmtDateTime(link.expiresAt)} · from ${link.issuedByName}`]}
                  right={link.expired ? <Badge tone="danger">Expired</Badge> : undefined}
                  onPress={() =>
                    forms.open({
                      title: `${link.userName}'s link`,
                      action: "accounts.sendLinkAgain",
                      args: { userId: link.userId },
                      fields: [],
                      submitLabel: "Send it again",
                      intro: (
                        <>
                          <Button
                            label="Make a new link"
                            variant="secondary"
                            onPress={() => {
                              forms.close();
                              confirmAction(SYSTEM, {
                                title: "Make a new link?",
                                message: "The old link stops working.",
                                confirm: "New link",
                                action: "accounts.newLink",
                                args: { userId: link.userId },
                                onDone: (result) => {
                                  void reload();
                                  showIssuedLink("New link", result.link as never, result.delivery as never);
                                },
                              });
                            }}
                          />
                          <Button
                            label="Delete the link"
                            variant="danger"
                            onPress={() => {
                              forms.close();
                              confirmAction(SYSTEM, { title: "Delete this link?", message: "It stops working at once.", confirm: "Delete", danger: true, action: "accounts.deleteLink", args: { linkId: link.id }, onDone: reload });
                            }}
                          />
                        </>
                      ),
                      onDone: (result) => {
                        void reload();
                        showIssuedLink("Link sent again", null, result.delivery as never);
                      },
                    })
                  }
                />
              ))}
            </Section>

            <Downloads area={SYSTEM} pdf="contract" label="Contract" />
            <FormModal area={SYSTEM} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}

