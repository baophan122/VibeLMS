"use client";

import { SelectField } from "@aws-amplify/ui-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  normalizeAudienceScope,
  type AudienceScope,
} from "@/lib/auth/audience-types";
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
  const normalized = normalizeAudienceScope(scope);
  if (normalized === "CLASSROOM") {
    return classroomTitle || t.audience.specificClassroom;
  }
  if (normalized === "DIRECT_STUDENT") {
    return studentName || t.audience.specificStudent;
  }
  if (normalized === "IELTS_STUDENTS") {
    return t.audience.ieltsStudents;
  }
  if (normalized === "COMMUNICATION_STUDENTS") {
    return t.audience.communicationStudents;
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
  allowPrivate = true,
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
  allowPrivate?: boolean;
  className?: string;
}) {
  const { t } = useLocale();
  const normalizedScope = normalizeAudienceScope(scope);
  const effectiveScope: AudienceScope =
    !allowPrivate && normalizedScope === "PRIVATE" ? "ALL" : normalizedScope;
  const needsTarget = effectiveScope === "CLASSROOM" || effectiveScope === "DIRECT_STUDENT";

  return (
    <div
      className={`grid grid-cols-1 items-end gap-3 ${needsTarget ? "sm:grid-cols-2" : ""} ${className}`}
    >
      <div className="min-w-0">
        <SelectField
          label={label ?? t.audience.label}
          value={effectiveScope}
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
          <option value="CLASSROOM">{t.audience.specificClassroom}</option>
          <option value="DIRECT_STUDENT">{t.audience.specificStudent}</option>
          <option value="ALL">{allOptionLabel ?? t.audience.allStudents}</option>
          <option value="IELTS_STUDENTS">{t.audience.ieltsStudents}</option>
          <option value="COMMUNICATION_STUDENTS">{t.audience.communicationStudents}</option>
          {allowPrivate && <option value="PRIVATE">{t.audience.privateOnly}</option>}
        </SelectField>
      </div>

      {effectiveScope === "CLASSROOM" && (
        <div className="min-w-0">
          <SelectField
            label={t.audience.classroomLabel}
            value={classroomId}
            isDisabled={classrooms.length === 0}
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

      {effectiveScope === "DIRECT_STUDENT" && (
        <div className="min-w-0">
          <SelectField
            label={t.audience.studentLabel}
            value={studentId}
            isDisabled={students.length === 0}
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
