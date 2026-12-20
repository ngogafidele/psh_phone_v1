import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { useFrame } from "../../../../../school/frame";
import { mark, TermChoice, type MarksClass, type Term } from "../../../../../school/studies";
import { Toggle } from "../../../../../ui/components";
import { Body, Downloads, Empty, ViewScreen } from "../../../../../ui/kit";
import { colors, space } from "../../../../../ui/theme";

type Cell = number | string | { text: string; tone: "muted" | "danger" } | null;
type Group = { id: string; label: string; title: string; columns: { key: string; label: string; title: string; outOf: number | null; emphasis?: boolean }[] };
type SheetRow = { id: string; name: string; studentNumber: string; position: number | null; total: number | null; percentage: number | null; cells: Record<string, Cell> };
type Data = {
  physicalClass: MarksClass;
  terms: Term[];
  term: Term | null;
  showYear?: boolean;
  detailed?: boolean;
  tvet?: boolean;
  reports?: boolean;
  sheet?: { groups: Group[]; rows: SheetRow[]; totalOutOf: number };
  note?: string;
  annualKey?: string;
  detailKey?: string;
};

const NAME_WIDTH = 150;
const CELL_WIDTH = 64;

function cellText(cell: Cell) {
  if (cell === null || cell === undefined) return "–";
  if (typeof cell === "number") return mark(cell);
  if (typeof cell === "string") return cell;
  return cell.text;
}

/** The marksheet: every subject's marks for each student, scrolled sideways as the website's table. */
export default function Marksheet() {
  const params = useLocalSearchParams<{ classId: string; term?: string }>();
  const { area } = useFrame();
  const [choice, setChoice] = useState<string | undefined>(params.term);
  const [detail, setDetail] = useState(false);

  return (
    <ViewScreen<Data>
      area={area}
      view="studies.marksheet"
      query={{ classId: params.classId, term: choice, detail: detail ? "1" : undefined }}
      title={(data) => `${data.physicalClass.name} marksheet`}
    >
      {(data) => {
        if (!data.term || !data.sheet) return <Empty title="No terms yet" />;

        const annualKey = data.annualKey ?? "annual";
        const query = `term=${data.showYear ? annualKey : data.term.id}${detail ? `&detail=${data.detailKey ?? "1"}` : ""}`;
        const columns = data.sheet.groups.flatMap((group) => group.columns.map((column) => ({ group, column })));

        return (
          <>
            <TermChoice terms={data.terms} value={data.showYear ? annualKey : data.term.id} onChange={setChoice} extra={[{ value: annualKey, label: "Year" }]} />
            <Toggle label="Show every part" value={detail} onChange={setDetail} hint="CAT, exam and each term's marks, not only the totals." />
            {data.note ? <Body muted>{data.note}</Body> : null}
            {data.sheet.rows.length === 0 ? <Empty title="No students this term" /> : null}
            <ScrollView horizontal>
              <View>
                <View style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: colors.border, paddingBottom: space.xs }}>
                  <Text style={{ width: NAME_WIDTH, fontWeight: "600", color: colors.text }}>Student</Text>
                  {columns.map(({ group, column }) => (
                    <Text key={`${group.id}:${column.key}`} style={{ width: CELL_WIDTH, fontSize: 12, fontWeight: "600", color: colors.text, textAlign: "center" }} numberOfLines={3}>
                      {group.label}
                      {"\n"}
                      {column.label}
                      {column.outOf ? ` /${column.outOf}` : ""}
                    </Text>
                  ))}
                  <Text style={{ width: CELL_WIDTH, fontSize: 12, fontWeight: "600", textAlign: "center", color: colors.text }}>Total{"\n"}/{data.sheet.totalOutOf}</Text>
                  <Text style={{ width: CELL_WIDTH, fontSize: 12, fontWeight: "600", textAlign: "center", color: colors.text }}>%</Text>
                  <Text style={{ width: CELL_WIDTH, fontSize: 12, fontWeight: "600", textAlign: "center", color: colors.text }}>Pos.</Text>
                </View>
                {data.sheet.rows.map((row) => (
                  <View key={row.id} style={{ flexDirection: "row", paddingVertical: space.xs, borderBottomWidth: 1, borderColor: colors.border }}>
                    <Text style={{ width: NAME_WIDTH, color: colors.text }} numberOfLines={2}>
                      {row.name}
                    </Text>
                    {columns.map(({ group, column }) => {
                      const cell = row.cells[`${group.id}:${column.key}`] ?? null;
                      const danger = typeof cell === "object" && cell !== null && cell.tone === "danger";

                      return (
                        <Text key={`${group.id}:${column.key}`} style={{ width: CELL_WIDTH, textAlign: "center", fontWeight: column.emphasis ? "600" : "400", color: danger ? colors.danger : colors.text }}>
                          {cellText(cell)}
                        </Text>
                      );
                    })}
                    <Text style={{ width: CELL_WIDTH, textAlign: "center", color: colors.text }}>{mark(row.total) || "–"}</Text>
                    <Text style={{ width: CELL_WIDTH, textAlign: "center", color: colors.text }}>{mark(row.percentage) || "–"}</Text>
                    <Text style={{ width: CELL_WIDTH, textAlign: "center", color: colors.text }}>{row.position ?? "–"}</Text>
                  </View>
                ))}
              </View>
            </ScrollView>
            {data.reports ? (
              <Downloads area={area} pdf={`studies/classes/${params.classId}/marksheet/export?${query}&format=pdf`} excel={`studies/classes/${params.classId}/marksheet/export?${query}`} label="Marksheet" />
            ) : null}
          </>
        );
      }}
    </ViewScreen>
  );
}
