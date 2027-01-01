"use client";

import { SelectField } from "@aws-amplify/ui-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { AudienceScope } from "@/lib/auth/audience-types";
import type { Messages } from "@/lib/i18n/messages";

export interface AudienceClassroomOption {
  id: string;
  title: string;
  isIeltsClass?: boolean;
}

export interface AudienceStudentOption {
  id: string;
  name: string;
  email?: string;
}

export function formatAudienceBadgeLabel(
  scope: string | null | undefined,
  classroomTitle: string | null | undefined,
  studentName: string | null | undefined,
  t: Messages,
): string {
  const normalized = String(scope ?? "ALL").toUpperCase();
  if (normalized === "CLASSROOM") {
    return classroomTitle || t.audience.specificClassroom;
  }
  if (normalized === "GENERAL_STUDENTS") {
    return t.audience.oneOnOneStudents;
  }
  if (normalized === "DIRECT_STUDENT") {
    return studentName || t.audience.specificStudent;
  }
  if (normalized === "PRIVATE") {
    return t.audience.privateOnly;
  }
  return t.audience.allStudents;
}

export function AudienceSelector({
  scope,
  classroomId,
  studentId,
  classrooms,
  students,
  onScopeChange,
  onClassroomChange,
  onStudentChange,
  label,
  allOptionLabel,
  className = "",
}: {
  scope: AudienceScope;
  classroomId: string;
  studentId: string;
  classrooms: AudienceClassroomOption[];
  students: AudienceStudentOption[];
  onScopeChange: (scope: AudienceScope) => void;
  onClassroomChange: (classroomId: string) => void;
  onStudentChange: (studentId: string) => void;
  label?: string;
  allOptionLabel?: string;
  className?: string;
}) {
  const { t } = useLocale();
  const needsTarget = scope === "CLASSROOM" || scope === "DIRECT_STUDENT";

  return (
    <div
      className={`grid grid-cols-1 items-end gap-3 ${needsTarget ? "sm:grid-cols-2" : ""} ${className}`}
    >
      <div className="min-w-0">
        <SelectField
          label={label ?? t.audience.label}
          value={scope}
          onChange={(e) => {
            const next = e.target.value as AudienceScope;
            onScopeChange(next);
            if (next === "CLASSROOM" && !classroomId && classrooms[0]) {
              onClassroomChange(classrooms[0].id);
            }
            if (next === "DIRECT_STUDENT" && !studentId && students[0]) {
              onStudentChange(students[0].id);
            }
          }}
        >
          <option value="ALL">{allOptionLabel ?? t.audience.allStudents}</option>
          <option value="CLASSROOM">{t.audience.specificClassroom}</option>
          <option value="GENERAL_STUDENTS">{t.audience.oneOnOneStudents}</option>
          <option value="DIRECT_STUDENT">{t.audience.specificStudent}</option>
          <option value="PRIVATE">{t.audience.privateOnly}</option>
        </SelectField>
      </div>

      {scope === "CLASSROOM" && (
        <div className="min-w-0">
          <SelectField
            label={t.audience.classroomLabel}
            value={classroomId}
            onChange={(e) => onClassroomChange(e.target.value)}
          >
            {classrooms.length === 0 ? (
              <option value="">{t.audience.noClassroomsOption}</option>
            ) : (
              classrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.isIeltsClass ? `${c.title} (IELTS)` : c.title}
                </option>
              ))
            )}
          </SelectField>
        </div>
      )}

      {scope === "DIRECT_STUDENT" && (
        <div className="min-w-0">
          <SelectField
            label={t.audience.studentLabel}
            value={studentId}
            onChange={(e) => onStudentChange(e.target.value)}
          >
            {students.length === 0 ? (
              <option value="">{t.audience.noStudentsOption}</option>
            ) : (
              students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.email ? `${s.name} (${s.email})` : s.name}
                </option>
              ))
            )}
          </SelectField>
        </div>
      )}
    </div>
  );
}
