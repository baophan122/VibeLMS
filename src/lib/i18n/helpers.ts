import type { Locale, Messages } from "@/lib/i18n/messages";

/**
 * Localizes an exercise or IELTS skill code into the active UI language.
 */
export function localizeExerciseSkill(skill: string, t: Messages): string {
  switch (skill) {
    case "LISTENING":
      return t.ielts.skillListening;
    case "READING":
      return t.ielts.skillReading;
    case "WRITING":
      return t.ielts.skillWriting;
    case "SPEAKING":
      return t.ielts.skillSpeaking;
    case "GRAMMAR":
      return t.exercises.skillGrammar;
    case "VOCABULARY":
      return t.exercises.skillVocabulary;
    case "MIXED":
      return t.exercises.skillMixed;
    default:
      return skill.replace(/_/g, " ");
  }
}

/**
 * Localizes a GradeRevision action enum string into a human-friendly label.
 */
export function revisionActionLabel(action: string, t: Messages, locale?: Locale): string {
  switch (action) {
    case "DRAFT_SAVED":
      return t.grading.revisionActionDraft;
    case "PUBLISHED":
      return t.grading.revisionActionPublished;
    case "REVISION_REQUESTED":
      return t.grading.revisionActionRevision;
    case "REGRADED":
      if (locale === "vi") return "Đã chấm lại";
      if (locale === "en") return "Regraded";
      return t.grading.revisionActionRegraded;
    default:
      return action.replace(/_/g, " ");
  }
}

const AUDIT_ACTION_LABELS: Record<string, { en: string; vi: string }> = {
  DB_BACKUP_DOWNLOADED: {
    en: "Database backup downloaded",
    vi: "Tải bản sao lưu dữ liệu",
  },
  CLASSROOM_UPDATED: {
    en: "Classroom updated",
    vi: "Cập nhật lớp học",
  },
  CLASSROOM_TEACHER_CHANGED: {
    en: "Classroom teacher reassigned",
    vi: "Đổi giáo viên lớp học",
  },
  CLASSROOM_DELETED: {
    en: "Classroom deleted",
    vi: "Xóa lớp học",
  },
  GDRIVE_CONNECTED: {
    en: "Google Drive connected",
    vi: "Kết nối Google Drive",
  },
  GDRIVE_CONFIG_UPDATED: {
    en: "Google Drive settings updated",
    vi: "Cập nhật cấu hình Google Drive",
  },
  GDRIVE_DISCONNECTED: {
    en: "Google Drive disconnected",
    vi: "Ngắt kết nối Google Drive",
  },
  SETTINGS_UPDATED: {
    en: "Settings updated",
    vi: "Cập nhật cài đặt",
  },
  SETTINGS_RESET: {
    en: "Settings reset to defaults",
    vi: "Khôi phục cài đặt mặc định",
  },
  PRUNE_TTS_CACHE: {
    en: "Audio cache cleared",
    vi: "Xóa bộ đệm âm thanh",
  },
  PRUNE_PREVIEW_CACHE: {
    en: "Preview cache cleared",
    vi: "Xóa bộ đệm xem trước",
  },
  OFFLOAD_FILES_TO_DRIVE: {
    en: "Files moved to Google Drive",
    vi: "Chuyển tệp lên Google Drive",
  },
  RETRY_TRANSCRIPT: {
    en: "Transcription re-queued",
    vi: "Tạo lại bản ghi lời thoại",
  },
  CANCEL_TRANSCRIPT: {
    en: "Transcription cancelled",
    vi: "Hủy tạo bản ghi lời thoại",
  },
  CLEAR_FAILED_TRANSCRIPTS: {
    en: "Failed transcriptions cleared",
    vi: "Xóa bản ghi lỗi",
  },
  REGENERATE_ALL_TRANSCRIPTS: {
    en: "Regenerated all transcripts",
    vi: "Tạo lại toàn bộ bản chép lời",
  },
  USER_CREATED: {
    en: "User account created",
    vi: "Tạo tài khoản",
  },
  USER_UPDATED: {
    en: "User account updated",
    vi: "Cập nhật tài khoản",
  },
  USER_DELETED: {
    en: "User account deleted",
    vi: "Xóa tài khoản",
  },
  USER_PASSWORD_RESET: {
    en: "Password reset",
    vi: "Đặt lại mật khẩu",
  },
  CLASS_REQUEST_APPROVED: {
    en: "Class request approved",
    vi: "Phê duyệt yêu cầu vào lớp",
  },
  CLASS_REQUEST_REJECTED: {
    en: "Class request declined",
    vi: "Từ chối yêu cầu vào lớp",
  },
};

const AUDIT_TARGET_LABELS: Record<string, { en: string; vi: string }> = {
  "SiteSetting:default": {
    en: "Platform Settings",
    vi: "Cài đặt hệ thống",
  },
  storage: {
    en: "Server Storage",
    vi: "Lưu trữ máy chủ",
  },
  transcription: {
    en: "Transcription Queue",
    vi: "Hàng đợi tạo bản ghi",
  },
  "vibelms.db": {
    en: "Database",
    vi: "Cơ sở dữ liệu",
  },
};

/**
 * Localizes an Admin AuditLog action code into a human-friendly EN or VI label.
 */
export function localizeAuditAction(action: string, locale: Locale): string {
  const mapped = AUDIT_ACTION_LABELS[action];
  if (mapped) return mapped[locale];
  const readable = action.replace(/_/g, " ").trim().toLowerCase();
  return readable ? readable.charAt(0).toUpperCase() + readable.slice(1) : action;
}

/**
 * Localizes internal AuditLog target identifiers (e.g. "SiteSetting:default") while
 * leaving user emails, classroom titles, and IDs untouched.
 */
export function localizeAuditTarget(target: string, locale: Locale): string {
  const mapped = AUDIT_TARGET_LABELS[target];
  return mapped ? mapped[locale] : target;
}

/**
 * Picks singular vs plural unit label for English counts while returning the single
 * Vietnamese unit form cleanly.
 */
export function pickCountUnit(
  count: number,
  singular: string,
  plural: string,
  locale?: Locale,
): string {
  if (locale === "vi") return plural;
  return Math.abs(count) === 1 ? singular : plural;
}

/**
 * Formats a count with its properly pluralized unit label (e.g. "1 student" / "2 students").
 */
export function formatCountUnit(
  count: number,
  singular: string,
  plural: string,
  locale?: Locale,
): string {
  return `${count} ${pickCountUnit(count, singular, plural, locale)}`;
}
