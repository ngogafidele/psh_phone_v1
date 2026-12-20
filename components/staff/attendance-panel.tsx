"use client";

import { CalendarPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { recordAttendanceAction } from "@/app/schools/[schoolId]/(workspace)/staff/actions";
import { StatusBadge } from "@/components/shared/status-badge";
import { Callout } from "@/components/shared/callout";
import { STAFF_ATTENDANCE_TONE } from "@/lib/status-tones";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { DateInput } from "@/components/shared/date-input";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { formatDate, kigaliIsoDate, STAFF_ATTENDANCE_STATUS_LABELS } from "@/lib/format";
import { StaffAttendanceStatus } from "@/lib/generated/prisma/enums";
import { recordAttendanceSchema } from "@/lib/schemas/staff";

export type AttendanceRecordView = {
  id: string;
  date: Date;
  status: StaffAttendanceStatus;
  minutesLate: number | null;
  notes: string | null;
  recordedBy: { id: string; name: string };
};

export type AttendanceSummaryView = {
  recorded: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  onLeave: number;
  attendanceRate: number | null;
};

export function AttendancePanel({
  schoolId,
  staffMemberId,
  staffName,
  termName,
  records,
  summary,
}: {
  schoolId: string;
  staffMemberId: string;
  staffName: string;
  termName: string | null;
  records: AttendanceRecordView[];
  summary: AttendanceSummaryView;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<StaffAttendanceStatus>(
    StaffAttendanceStatus.PRESENT,
  );

  const isLate = status === StaffAttendanceStatus.LATE;
  // Kigali's today, not UTC's.
  const today = kigaliIsoDate();

  function reset() {
    setErrors({});
    setFormError(null);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset();

    const formData = new FormData(event.currentTarget);
    formData.set("staffMemberId", staffMemberId);

    if (!isLate) {
      formData.set("minutesLate", "");
    }

    const parsed = recordAttendanceSchema.safeParse(
      Object.fromEntries(formData),
    );

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      const result = await recordAttendanceAction(schoolId, formData).catch(() => ({
        ok: false as const,
        error: "The day was not recorded: the connection dropped. Try again.",
        fieldErrors: undefined,
      }));

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success("Attendance recorded.");
      setOpen(false);
      reset();
      router.refresh();
    });
  }

  const columns: ResponsiveColumn<AttendanceRecordView>[] = [
    {
      key: "date",
      header: "Date",
      card: "title",
      className: "whitespace-nowrap",
      cell: (record) => formatDate(record.date),
    },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: (record) => (
        <StatusBadge tone={STAFF_ATTENDANCE_TONE[record.status]}>
          {STAFF_ATTENDANCE_STATUS_LABELS[record.status]}
        </StatusBadge>
      ),
    },
    {
      key: "late",
      header: "Late by",
      card: "meta",
      className: "tabular-nums",
      cell: (record) =>
        record.minutesLate ? (
          <>
            <span className="md:hidden">Late by </span>
            {record.minutesLate} min
          </>
        ) : null,
    },
    {
      // On a phone only when there are some.
      key: "notes",
      header: "Notes",
      card: "meta",
      className: "max-w-xs whitespace-normal text-muted-foreground",
      cell: (record) => record.notes,
    },
    {
      key: "recordedBy",
      header: "Recorded by",
      card: "meta",
      className: "text-muted-foreground",
      cell: (record) => (
        <>
          <span className="md:hidden">by </span>
          {record.recordedBy.name}
        </>
      ),
    },
  ];

  return (
    <section aria-label="Staff attendance" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Attendance</h2>
          <p className="text-sm text-muted-foreground">
            {termName
              ? `Recorded days in ${termName}.`
              : "No term is currently set for this school."}
          </p>
        </div>

        <Dialog
          open={open}
          onOpenChange={(next) => {
            if (pending) return;
            setOpen(next);
            if (!next) reset();
          }}
        >
          <DialogTrigger
            render={
              <Button size="sm" variant="outline">
                <CalendarPlus /> Record day
              </Button>
            }
          />

          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Record attendance</DialogTitle>
              <DialogDescription>
                Log a day for {staffName}. Recording a day that already has an
                entry replaces it.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={onSubmit} noValidate>
              <FieldGroup>
                {formError ? (
                  <Callout tone="danger" role="alert">
                    {formError}
                  </Callout>
                ) : null}

                <Field data-invalid={Boolean(errors.date)}>
                  <FieldLabel htmlFor="date">Date</FieldLabel>
                  <DateInput
                    id="date"
                    name="date"
                    max={today}
                    defaultValue={today}
                    aria-invalid={Boolean(errors.date)}
                  />
                  <FieldError
                    errors={errors.date?.map((message) => ({ message }))}
                  />
                </Field>

                <Field data-invalid={Boolean(errors.status)}>
                  <FieldLabel htmlFor="status">Status</FieldLabel>
                  <NativeSelect
                    id="status"
                    name="status"
                    value={status}
                    onChange={(event) =>
                      setStatus(event.target.value as StaffAttendanceStatus)
                    }
                    aria-invalid={Boolean(errors.status)}
                  >
                    {Object.values(StaffAttendanceStatus).map((value) => (
                      <option key={value} value={value}>
                        {STAFF_ATTENDANCE_STATUS_LABELS[value]}
                      </option>
                    ))}
                  </NativeSelect>
                  <FieldError
                    errors={errors.status?.map((message) => ({ message }))}
                  />
                </Field>

                {isLate ? (
                  <Field data-invalid={Boolean(errors.minutesLate)}>
                    <FieldLabel htmlFor="minutesLate">Minutes late</FieldLabel>
                    <Input
                      id="minutesLate"
                      name="minutesLate"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={600}
                      aria-invalid={Boolean(errors.minutesLate)}
                    />
                    <FieldError
                      errors={errors.minutesLate?.map((message) => ({
                        message,
                      }))}
                    />
                  </Field>
                ) : (
                  <FieldDescription>
                    Minutes late are recorded only on a late entry.
                  </FieldDescription>
                )}

                <Field>
                  <FieldLabel htmlFor="notes">
                    Notes{" "}
                    <span className="text-muted-foreground">(optional)</span>
                  </FieldLabel>
                  <Input id="notes" name="notes" />
                </Field>
              </FieldGroup>

              <DialogFooter className="mt-6">
                <DialogClose
                  render={<Button type="button" variant="outline" disabled={pending} />}
                >
                  Cancel
                </DialogClose>
                <Button type="submit" pending={pending} pendingLabel="Recording…">
                  <CalendarPlus />
                  Record
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Present + late + absent + excused + on leave = recorded (SF-12). */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {[
          { label: "Recorded", value: summary.recorded, tone: "" },
          { label: "Present", value: summary.present, tone: "text-success-strong" },
          { label: "Late", value: summary.late, tone: "text-warning-strong" },
          { label: "Absent", value: summary.absent, tone: "text-danger-strong" },
          { label: "Excused", value: summary.excused, tone: "" },
          { label: "On leave", value: summary.onLeave, tone: "" },
          {
            label: "Rate",
            value:
              summary.attendanceRate === null
                ? "—"
                : `${summary.attendanceRate}%`,
            tone: "",
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-lg bg-card px-3 py-2 ring-1 ring-border"
          >
            <p className="text-sm text-muted-foreground">{stat.label}</p>
            <p
              className={`text-lg font-semibold tabular-nums ${stat.tone}`}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {records.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          No attendance recorded for this term yet.
        </p>
      ) : (
        <ResponsiveTable
          label={`Attendance for ${staffName}`}
          rows={records}
          columns={columns}
          rowKey={(record) => record.id}
          className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
        />
      )}
    </section>
  );
}
