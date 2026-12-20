import { useState } from "react";

import { showIssuedLink } from "../../../school/links";
import { label, useFrame } from "../../../school/frame";
import { optionsFrom } from "../../../school/options";
import { staffFields } from "../../../school/staff-forms";
import { Button, Field } from "../../../ui/components";
import { FormModal, kigaliToday, Select, useForms } from "../../../ui/forms";
import { Badge, Downloads, Empty, Pager, Row, Stat, StatGrid, ViewScreen } from "../../../ui/kit";
import { fmtNumber } from "../../../lib/format";

type Member = { id: string; name: string; staffNumber: string; position: string; positionOther: string | null; status: string; phone: string | null };
type Data = {
  overview: { total: number; teaching: number; nonTeaching: number; onLeave: number };
  directory: { members: Member[]; total: number; page: number; pageCount: number };
  suggestedNumber: string | null;
  canAdd: boolean;
  seesAll: boolean;
  ownId: string | null;
};

/** The staff list, as the website's Staff page: everyone sees it; profiles open as the website allows. */
export default function StaffList() {
  const { frame, area } = useFrame();
  const forms = useForms();
  const [filters, setFilters] = useState({ q: "", position: "", employment: "", status: "", sort: "name", direction: "asc" });
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const set = (next: Partial<typeof filters>) => {
    setFilters({ ...filters, ...next });
    setPage(1);
  };
  const exportQuery = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <ViewScreen<Data> area={area} view="staff.list" query={{ ...filters, page }} title="Staff">
      {(data, reload) => (
        <>
          {data.canAdd ? (
            <Button
              label="Add staff member"
              onPress={() =>
                forms.open({
                  title: "Add staff member",
                  action: "staff.create",
                  fields: staffFields(frame, false),
                  initial: { hireDate: kigaliToday(), employmentType: "FULL_TIME" },
                  intro: data.suggestedNumber ? <Badge tone="info">{`Their staff ID will be ${data.suggestedNumber}`}</Badge> : undefined,
                  submitLabel: "Add staff member",
                  onDone: (result) => {
                    const login = result.login as { setupLink: { url: string; expiresAt: string } | null; delivery: never } | null;
                    if (login) showIssuedLink(`${String(result.name)} added`, login.setupLink, login.delivery);
                    void reload();
                  },
                  success: "Staff member added.",
                })
              }
            />
          ) : null}
          <StatGrid>
            <Stat label="Total staff" value={fmtNumber(data.overview.total)} tone="info" />
            <Stat label="Teaching" value={fmtNumber(data.overview.teaching)} />
            <Stat label="Non-teaching" value={fmtNumber(data.overview.nonTeaching)} />
            <Stat label="On leave" value={fmtNumber(data.overview.onLeave)} tone={data.overview.onLeave > 0 ? "warning" : undefined} />
          </StatGrid>
          <Field label="Search by name or staff ID" value={q} onChangeText={setQ} returnKeyType="search" onSubmitEditing={() => set({ q })} onBlur={() => q !== filters.q && set({ q })} />
          <Select label="Position" value={filters.position} allowEmpty="Any position" options={optionsFrom(frame, "position")} onChange={(position) => set({ position })} />
          <Select label="Employment" value={filters.employment} allowEmpty="Any employment" options={optionsFrom(frame, "employmentType")} onChange={(employment) => set({ employment })} />
          <Select label="Status" value={filters.status} allowEmpty="Any status" options={optionsFrom(frame, "staffStatus")} onChange={(status) => set({ status })} />
          <Select
            label="Sort by"
            value={`${filters.sort}:${filters.direction}`}
            options={[
              { value: "name:asc", label: "Name, A to Z" },
              { value: "name:desc", label: "Name, Z to A" },
              { value: "staffNumber:asc", label: "Staff ID" },
              { value: "position:asc", label: "Position" },
              { value: "hireDate:desc", label: "Newest first" },
              { value: "hireDate:asc", label: "Longest serving first" },
            ]}
            onChange={(next) => {
              const [sort, direction] = next.split(":");
              set({ sort: sort!, direction: direction! });
            }}
          />
          {data.directory.members.length === 0 ? (
            <Empty title="No staff match">Try a different search, or clear the filters.</Empty>
          ) : (
            data.directory.members.map((member) => (
              <Row
                key={member.id}
                title={member.name}
                lines={[`${member.staffNumber} · ${member.position === "OTHER" && member.positionOther ? member.positionOther : label(frame, "position", member.position)}`]}
                right={member.status !== "ACTIVE" ? <Badge tone={member.status === "ON_LEAVE" ? "warning" : "neutral"}>{label(frame, "staffStatus", member.status)}</Badge> : undefined}
                href={data.seesAll || member.id === data.ownId ? `/staff/${member.id}` : undefined}
              />
            ))
          )}
          <Pager page={data.directory.page} pageCount={data.directory.pageCount} onPage={setPage} />
          <Downloads area={area} pdf={`staff/export?format=pdf${exportQuery ? `&${exportQuery}` : ""}`} excel={`staff/export${exportQuery ? `?${exportQuery}` : ""}`} />
          <FormModal area={area} config={forms.config} onClose={forms.close} />
        </>
      )}
    </ViewScreen>
  );
}
