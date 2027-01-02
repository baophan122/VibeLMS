"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Flex,
  Heading,
  SelectField,
  SwitchField,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Text,
  TextAreaField,
  TextField,
} from "@aws-amplify/ui-react";
import {
  AlertTriangle,
  Archive,
  Award,
  BookOpen,
  Calendar,
  Cloud,
  Crop,
  Download,
  FolderOpen,
  HardDrive,
  History,
  Layers,
  LayoutDashboard,
  Loader2,
  Lock,
  Mail,
  Megaphone,
  Palette,
  Receipt,
  RotateCcw,
  Save,
  Send,
  Settings,
  Shield,
  SlidersHorizontal,
  Trash2,
  Type,
  Unlock,
  Upload,
  Users,
  Wrench,
  ClipboardCheck,
} from "lucide-react";
import { BrandLockup, BrandMark, ConfirmDialog, StatCard } from "@/components/ui";
import { ClassRequestsCard } from "@/components/classrooms/ClassRequestsCard";
import {
  ClassroomDeleteModal,
  type ClassroomResourceCounts,
} from "@/components/classrooms/ClassroomDeleteModal";
import { useLocale } from "@/components/providers/LocaleProvider";
import { compressImageFile } from "@/lib/media/compress";
import { trimLogoFromUrl, trimLogoImageFile } from "@/lib/media/trim-logo";
import type { ClassroomDeleteResourcePolicy } from "@/lib/classrooms/delete-classroom";
import type { DriveStatusSummary } from "@/lib/storage/gdrive-config";
import { localizeAuditAction, localizeAuditTarget } from "@/lib/i18n/helpers";
import { resolveNavLabel } from "@/lib/i18n/nav-labels";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import {
  DEFAULT_SITE_SETTINGS,
  RADIUS_PRESET_MAP,
  type AnnouncementTone,
  type BorderRadiusPreset,
  type DefaultColorMode,
  type DefaultVoiceAccent,
  type EmailVerificationMode,
  type FontScalePreset,
  type SiteSettings,
} from "@/lib/settings/defaults";
import type { SmtpStatusSummary } from "@/lib/email/mailer";

const AdminUsersClient = dynamic(
  () => import("@/components/admin/AdminUsersClient").then((m) => m.AdminUsersClient),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton h-96 w-full" aria-hidden="true" />,
  },
);

const EmailTemplatesEditor = dynamic(
  () => import("@/components/admin/EmailTemplatesEditor").then((m) => m.EmailTemplatesEditor),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton h-72 w-full" aria-hidden="true" />,
  },
);

const GoogleDriveSettingsCard = dynamic(
  () => import("@/components/admin/GoogleDriveSettingsCard").then((m) => m.GoogleDriveSettingsCard),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton h-64 w-full" aria-hidden="true" />,
  },
);

const AdminStorageOpsCard = dynamic(
  () => import("@/components/admin/AdminStorageOpsCard").then((m) => m.AdminStorageOpsCard),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton h-64 w-full" aria-hidden="true" />,
  },
);

const TuitionSlipClient = dynamic(
  () => import("@/components/admin/TuitionSlipClient").then((m) => m.TuitionSlipClient),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton h-96 w-full" aria-hidden="true" />,
  },
);

const COMMON_TIMEZONES = [
  "Asia/Ho_Chi_Minh",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Sydney",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Los_Angeles",
  "UTC",
] as const;

const TIMEZONE_LABELS: Record<string, { en: string; vi: string }> = {
  "Asia/Ho_Chi_Minh": {
    en: "Ho Chi Minh City (UTC+7)",
    vi: "TP. Hồ Chí Minh (UTC+7)",
  },
  "Asia/Bangkok": {
    en: "Bangkok (UTC+7)",
    vi: "Bangkok (UTC+7)",
  },
  "Asia/Singapore": {
    en: "Singapore (UTC+8)",
    vi: "Singapore (UTC+8)",
  },
  "Asia/Tokyo": {
    en: "Tokyo (UTC+9)",
    vi: "Tokyo (UTC+9)",
  },
  "Asia/Seoul": {
    en: "Seoul (UTC+9)",
    vi: "Seoul (UTC+9)",
  },
  "Australia/Sydney": {
    en: "Sydney (UTC+10/+11)",
    vi: "Sydney (UTC+10/+11)",
  },
  "Europe/London": {
    en: "London (UTC+0/+1)",
    vi: "Luân Đôn (UTC+0/+1)",
  },
  "Europe/Berlin": {
    en: "Berlin (UTC+1/+2)",
    vi: "Berlin (UTC+1/+2)",
  },
  "America/New_York": {
    en: "New York (UTC-5/-4)",
    vi: "New York (UTC-5/-4)",
  },
  "America/Los_Angeles": {
    en: "Los Angeles (UTC-8/-7)",
    vi: "Los Angeles (UTC-8/-7)",
  },
  UTC: {
    en: "UTC",
    vi: "UTC",
  },
};

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  avatarColor?: string;
  avatarFileId?: string | null;
  teacherCode?: string | null;
  assignedTeacherId?: string | null;
  ieltsAccessEnabled?: boolean;
  classroomId?: string | null;
  classroomTitle?: string | null;
  classroomIsIelts?: boolean;
  bio?: string;
  targetBand?: number | null;
  isActive: boolean;
  createdAt: string;
}

export interface AdminClassRequestRow {
  id: string;
  kind: "IELTS_JOIN" | "CLASS_SWITCH";
  createdAt: string;
  student: { id: string; name: string; email: string };
  fromClassroom: { id: string; title: string } | null;
  targetClassroom: { id: string; title: string; isIeltsClass: boolean };
}

export interface AdminClassroomRow {
  id: string;
  title: string;
  levelLabel: string;
  teacherId: string;
  teacherName: string;
  joinCode: string;
  joinEnabled: boolean;
  isIeltsClass: boolean;
  isArchived: boolean;
  studentCount: number;
  resourceCounts?: ClassroomResourceCounts;
}

interface BandRow {
  min: number;
  max: number;
  band: number;
}

export interface AuditLogRow {
  id: string;
  actorEmail: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

type AdminTab =
  | "overview"
  | "styling"
  | "sections"
  | "controls"
  | "users"
  | "classrooms"
  | "tuition"
  | "audit";

type ControlsSection = "general" | "storage" | "email" | "maintenance";

const THEME_PRESETS = [
  { name: "Vibe Classic", primary: "#1D4E89", secondary: "#0E7490", accent: "#7C3AED" },
  { name: "Oxford Forest", primary: "#14532D", secondary: "#0F766E", accent: "#CA8A04" },
  { name: "Royal Indigo", primary: "#312E81", secondary: "#0369A1", accent: "#DB2777" },
  { name: "Slate Crimson", primary: "#881337", secondary: "#334155", accent: "#D97706" },
  { name: "Teal Scholar", primary: "#0E7490", secondary: "#1D4E89", accent: "#059669" },
] as const;

const NAV_FIELDS: Array<{
  key:
    | "navDashboardLabel"
    | "navScheduleLabel"
    | "navClassroomsLabel"
    | "navExercisesLabel"
    | "navGradingLabel"
    | "navIeltsLabel"
    | "navVocabLabel"
    | "navMaterialsLabel"
    | "navAdminLabel";
  navKey: "dashboard" | "schedule" | "classrooms" | "exercises" | "grading" | "ielts" | "vocab" | "materials" | "admin";
  route: string;
  defaultLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { key: "navDashboardLabel", navKey: "dashboard", route: "/dashboard", defaultLabel: "Dashboard", icon: LayoutDashboard },
  { key: "navScheduleLabel", navKey: "schedule", route: "/schedule", defaultLabel: "Schedule", icon: Calendar },
  { key: "navClassroomsLabel", navKey: "classrooms", route: "/classrooms", defaultLabel: "Classrooms", icon: Users },
  { key: "navExercisesLabel", navKey: "exercises", route: "/exercises", defaultLabel: "Exercises", icon: BookOpen },
  { key: "navGradingLabel", navKey: "grading", route: "/grading", defaultLabel: "Grading Queue", icon: ClipboardCheck },
  { key: "navIeltsLabel", navKey: "ielts", route: "/ielts", defaultLabel: "IELTS Practice", icon: Award },
  { key: "navVocabLabel", navKey: "vocab", route: "/vocab", defaultLabel: "Vocabulary", icon: Layers },
  { key: "navMaterialsLabel", navKey: "materials", route: "/materials", defaultLabel: "Materials", icon: FolderOpen },
  { key: "navAdminLabel", navKey: "admin", route: "/admin", defaultLabel: "Admin Console", icon: Shield },
];

export function AdminConsoleClient({
  currentAdminId,
  adminEmail = "",
  smtpStatus = { configured: false, host: null, port: null, from: null },
  initialDriveStatus,
  driveCallbackUrl = "",
  initialTab,
  initialDriveNotice = null,
  initialSettings,
  initialUsers,
  initialClassrooms,
  initialClassRequests = [],
  stats,
  bandTables,
  auditLogs = [],
}: {
  currentAdminId?: string;
  adminEmail?: string;
  smtpStatus?: SmtpStatusSummary;
  initialDriveStatus?: DriveStatusSummary;
  driveCallbackUrl?: string;
  initialTab?: string;
  initialDriveNotice?: { kind: "success" | "error"; text: string } | null;
  initialSettings: SiteSettings;
  initialUsers: AdminUserRow[];
  initialClassrooms: AdminClassroomRow[];
  initialClassRequests?: AdminClassRequestRow[];
  stats: {
    usersCount: number;
    classroomsCount: number;
    testsCount: number;
    vocabDecksCount: number;
    storageLabel: string;
    fileCount: number;
    driveStorageLabel?: string;
    driveFileCount?: number;
  };
  bandTables: Array<{ title: string; rows: BandRow[] }>;
  auditLogs?: AuditLogRow[];
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const validTabs: readonly AdminTab[] = [
    "overview",
    "styling",
    "sections",
    "controls",
    "users",
    "classrooms",
    "tuition",
    "audit",
  ];
  const resolvedInitialTab: AdminTab =
    initialTab && validTabs.includes(initialTab as AdminTab)
      ? (initialTab as AdminTab)
      : initialDriveNotice
        ? "controls"
        : "overview";
  const [tab, setTab] = useState<AdminTab>(resolvedInitialTab);
  const [controlsSection, setControlsSection] = useState<ControlsSection>(
    initialDriveNotice ? "storage" : "general",
  );
  const [visitedStorage, setVisitedStorage] = useState(Boolean(initialDriveNotice));
  const [visitedEmail, setVisitedEmail] = useState(false);

  useEffect(() => {
    if (controlsSection === "storage") setVisitedStorage(true);
    if (controlsSection === "email") setVisitedEmail(true);
  }, [controlsSection]);
  const [draft, setDraft] = useState<SiteSettings>(initialSettings);
  const [savedSettings, setSavedSettings] = useState<SiteSettings>(initialSettings);
  const [defaultNewCardsInput, setDefaultNewCardsInput] = useState(
    String(initialSettings.defaultNewCardsPerDay),
  );
  const [maxUploadSizeInput, setMaxUploadSizeInput] = useState(
    String(initialSettings.maxUploadSizeMb),
  );
  const [emailTemplatesDirty, setEmailTemplatesDirty] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [classrooms, setClassrooms] = useState<AdminClassroomRow[]>(initialClassrooms);
  const [classroomsCount, setClassroomsCount] = useState(stats.classroomsCount);
  const [classroomBusyId, setClassroomBusyId] = useState<string | null>(null);
  const [deleteClassroomTarget, setDeleteClassroomTarget] = useState<AdminClassroomRow | null>(null);
  const [deletingClassroom, setDeletingClassroom] = useState(false);
  const [classRequests, setClassRequests] = useState<AdminClassRequestRow[]>(initialClassRequests);
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testEmailTo, setTestEmailTo] = useState(adminEmail);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<"logo" | "favicon" | null>(null);
  const [trimmingLogo, setTrimmingLogo] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const activeTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setClassrooms(initialClassrooms);
  }, [initialClassrooms]);

  useEffect(() => {
    setClassroomsCount(stats.classroomsCount);
  }, [stats.classroomsCount]);

  useEffect(() => {
    setClassRequests(initialClassRequests);
  }, [initialClassRequests]);

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ behavior: "auto", inline: "nearest", block: "nearest" });
  }, [tab]);

  function clampSettingInt(raw: string, min: number, max: number, fallback: number): number {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(min, Math.min(max, Math.round(parsed)));
  }

  async function uploadBrandImage(kind: "logo" | "favicon", file: File | undefined) {
    if (!file || uploadingAsset != null || trimmingLogo || saving) return;
    setUploadingAsset(kind);
    setError(null);
    setMessage(null);
    try {
      let fileToUpload = file;
      if (kind === "logo") {
        const trimmed = await trimLogoImageFile(file);
        fileToUpload = trimmed.trimmed
          ? trimmed.file
          : (await compressImageFile(trimmed.file)).file;
      } else {
        const optimized = await compressImageFile(file);
        fileToUpload = optimized.file;
      }
      const fd = new FormData();
      fd.append("file", fileToUpload);
      fd.append("category", "IMAGE");
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.file?.id) {
        setError(data?.error ?? t.admin.uploadAssetFailed);
        return;
      }
      const field = kind === "logo" ? "logoFileId" : "faviconFileId";
      await saveSettings(
        { [field]: data.file.id },
        kind === "logo" ? t.admin.customLogoLabel : t.admin.customFaviconLabel,
      );
    } catch {
      setError(t.admin.uploadAssetFailed);
    } finally {
      setUploadingAsset(null);
    }
  }

  async function trimExistingLogo() {
    if (!draft.logoFileId || trimmingLogo || uploadingAsset != null || saving) return;
    setTrimmingLogo(true);
    setError(null);
    setMessage(null);
    try {
      const trimmed = await trimLogoFromUrl(`/api/files/${draft.logoFileId}`);
      if (!trimmed.trimmed) {
        setMessage(t.admin.logoTrimmedMsg);
        return;
      }
      const fd = new FormData();
      fd.append("file", trimmed.file);
      fd.append("category", "IMAGE");
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.file?.id) {
        setError(data?.error ?? t.admin.uploadAssetFailed);
        return;
      }
      await saveSettings(
        { logoFileId: data.file.id },
        t.admin.customLogoLabel,
        t.admin.logoTrimmedMsg,
      );
    } catch {
      setError(t.admin.uploadAssetFailed);
    } finally {
      setTrimmingLogo(false);
    }
  }

  function updateField<K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setMessage(null);
    setError(null);
  }

  async function saveSettings(
    subset?: Partial<SiteSettings>,
    label = t.admin.tabControls,
    customSuccessMessage?: string,
  ): Promise<boolean> {
    if (saving) return false;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const payload = subset ?? {
        brandName: draft.brandName,
        brandTagline: draft.brandTagline,
        logoFileId: draft.logoFileId,
        faviconFileId: draft.faviconFileId,
        announcementBanner: draft.announcementBanner,
        announcementTone: draft.announcementTone,
        primaryColor: draft.primaryColor,
        secondaryColor: draft.secondaryColor,
        accentColor: draft.accentColor,
        borderRadius: draft.borderRadius,
        fontScale: draft.fontScale,
        defaultColorMode: draft.defaultColorMode,
        navDashboardLabel: draft.navDashboardLabel,
        navScheduleLabel: draft.navScheduleLabel,
        navClassroomsLabel: draft.navClassroomsLabel,
        navExercisesLabel: draft.navExercisesLabel,
        navGradingLabel: draft.navGradingLabel,
        navIeltsLabel: draft.navIeltsLabel,
        navVocabLabel: draft.navVocabLabel,
        navMaterialsLabel: draft.navMaterialsLabel,
        navAdminLabel: draft.navAdminLabel,
        allowSelfRegistration: draft.allowSelfRegistration,
        defaultJoinEnabled: draft.defaultJoinEnabled,
        defaultNewCardsPerDay: Number(draft.defaultNewCardsPerDay),
        defaultVoiceAccent: draft.defaultVoiceAccent,
        timezone: draft.timezone,
        enableVocabSection: draft.enableVocabSection,
        enableIeltsPracticeMode: draft.enableIeltsPracticeMode,
        enableExamNotes: draft.enableExamNotes,
        enableAudioTranscription: draft.enableAudioTranscription,
        enableSpeakerDiarization: draft.enableSpeakerDiarization,
        maxUploadSizeMb: Number(draft.maxUploadSizeMb),
        emailVerificationMode: draft.emailVerificationMode,
        emailTemplatesJson: draft.emailTemplatesJson,
        maintenanceMessage: draft.maintenanceMessage,
      };
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.settings) {
        const rawErr = typeof data?.error === "string" ? data.error : "";
        setError(
          /timezone/i.test(rawErr)
            ? t.admin.timezoneInvalid
            : rawErr || t.admin.saveSettingsFailed,
        );
        return false;
      }
      if (subset) {
        const applySubset = (prev: SiteSettings) => {
          const next = { ...prev };
          for (const key of Object.keys(subset) as Array<keyof SiteSettings>) {
            (next as Record<string, unknown>)[key] = data.settings[key];
          }
          return next;
        };
        setDraft(applySubset);
        setSavedSettings(applySubset);
        if ("defaultNewCardsPerDay" in subset) {
          setDefaultNewCardsInput(String(data.settings.defaultNewCardsPerDay));
        }
        if ("maxUploadSizeMb" in subset) {
          setMaxUploadSizeInput(String(data.settings.maxUploadSizeMb));
        }
      } else {
        setDraft(data.settings);
        setSavedSettings(data.settings);
        setDefaultNewCardsInput(String(data.settings.defaultNewCardsPerDay));
        setMaxUploadSizeInput(String(data.settings.maxUploadSizeMb));
      }
      setMessage(
        customSuccessMessage ?? t.admin.settingsSectionSaved.replace("{section}", label),
      );
      router.refresh();
      return true;
    } catch {
      setError(t.admin.networkSaveError);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function sendTestEmail() {
    setSendingTestEmail(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/email-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: testEmailTo.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.admin.testEmailFailed);
        return;
      }
      setMessage(t.admin.testEmailSentMsg.replace("{email}", data.to ?? testEmailTo));
    } catch {
      setError(t.admin.testEmailFailed);
    } finally {
      setSendingTestEmail(false);
    }
  }

  async function resetDefaults() {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reset: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.settings) {
        setError(data?.error ?? t.admin.resetDefaultsFailed);
        return;
      }
      setDraft(data.settings);
      setSavedSettings(data.settings);
      setDefaultNewCardsInput(String(data.settings.defaultNewCardsPerDay));
      setMaxUploadSizeInput(String(data.settings.maxUploadSizeMb));
      setEmailTemplatesDirty(false);
      setResetConfirmOpen(false);
      setMessage(t.admin.defaultsResetMsg);
      router.refresh();
    } catch {
      setError(t.admin.resetDefaultsFailed);
    } finally {
      setSaving(false);
    }
  }

  const activeTeachers = useMemo(
    () =>
      initialUsers.filter(
        (u) => (u.role === "TEACHER" || u.role === "ADMIN") && u.isActive,
      ),
    [initialUsers],
  );

  const tuitionStudents = useMemo(
    () =>
      initialUsers
        .filter((u) => u.role === "STUDENT" && u.isActive)
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          classroom: u.classroomTitle ?? null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [initialUsers],
  );

  const timezoneOptions = useMemo(() => {
    const cur = draft.timezone?.trim();
    if (cur && !(COMMON_TIMEZONES as readonly string[]).includes(cur)) {
      return [cur, ...COMMON_TIMEZONES];
    }
    return [...COMMON_TIMEZONES];
  }, [draft.timezone]);

  async function patchClassroom(
    classroomId: string,
    patch: { joinEnabled?: boolean; isArchived?: boolean; teacherId?: string },
  ) {
    if (classroomBusyId) return;
    setClassroomBusyId(classroomId);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/classrooms/${classroomId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.classroom) {
        setClassrooms((prev) =>
          prev.map((c) =>
            c.id === classroomId
              ? {
                  ...c,
                  joinEnabled: data.classroom.joinEnabled,
                  isArchived: data.classroom.isArchived,
                  teacherId: data.classroom.teacherId ?? c.teacherId,
                  teacherName: data.classroom.teacherName ?? c.teacherName,
                }
              : c,
          ),
        );
        if (patch.teacherId) {
          setMessage(t.admin.classroomTeacherUpdatedMsg);
        }
      } else {
        setError(data?.error ?? t.admin.updateClassroomFailed);
      }
    } catch {
      setError(t.admin.updateClassroomFailed);
    } finally {
      setClassroomBusyId(null);
    }
  }

  async function confirmDeleteClassroom(resourcePolicy: ClassroomDeleteResourcePolicy) {
    if (deletingClassroom || !deleteClassroomTarget) return;
    setDeletingClassroom(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/classrooms/${deleteClassroomTarget.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resourcePolicy }),
      });
      if (res.ok) {
        setClassrooms((prev) => prev.filter((c) => c.id !== deleteClassroomTarget.id));
        setClassroomsCount((prev) => Math.max(0, prev - 1));
        setDeleteClassroomTarget(null);
        setMessage(t.admin.classroomDeletedMsg);
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data?.error ?? t.classrooms.deleteClassroomError);
        setDeleteClassroomTarget(null);
      }
    } catch {
      setError(t.classrooms.deleteClassroomError);
      setDeleteClassroomTarget(null);
    } finally {
      setDeletingClassroom(false);
    }
  }

  async function decideClassRequest(requestId: string, decision: "APPROVE" | "REJECT") {
    if (requestBusyId) return;
    setRequestBusyId(requestId);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/classrooms/requests/${requestId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: decision }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? t.classrooms.requestActionFailed);
        return;
      }
      setClassRequests((prev) => prev.filter((r) => r.id !== requestId));
      setMessage(
        decision === "APPROVE" ? t.classrooms.requestApprovedMsg : t.classrooms.requestRejectedMsg,
      );
      router.refresh();
    } catch {
      setError(t.classrooms.requestActionFailed);
    } finally {
      setRequestBusyId(null);
    }
  }

  const previewRadius = RADIUS_PRESET_MAP[draft.borderRadius] ?? "0.875rem";
  const previewFontScaleLabel =
    draft.fontScale === "compact"
      ? t.admin.scaleCompact
      : draft.fontScale === "comfortable"
        ? t.admin.scaleComfortable
        : t.admin.scaleDefault;
  const previewBorderRadiusLabel =
    draft.borderRadius === "sharp"
      ? t.admin.radiusSharp
      : draft.borderRadius === "pill"
        ? t.admin.radiusPill
        : t.admin.radiusRounded;
  const previewToneClass =
    draft.announcementTone === "warning"
      ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
      : draft.announcementTone === "success"
        ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        : "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-200";

  return (
    <div className="space-y-6">
      {/* Tab Navigation */}
      <div
        role="tablist"
        aria-label={t.nav.admin}
        onKeyDown={(e) =>
          handleTabListKeyDown(e, validTabs, tab, (nextTab) => {
            setTab(nextTab);
            setMessage(null);
            setError(null);
          })
        }
        className="no-print vibe-segmented vibe-segmented-md flex overflow-x-auto sm:flex-wrap"
      >
        {(
          [
            { key: "overview", label: t.admin.tabOverview, icon: LayoutDashboard },
            { key: "styling", label: t.admin.tabStyling, icon: Palette },
            { key: "sections", label: t.admin.tabSections, icon: Type },
            { key: "controls", label: t.admin.tabControls, icon: SlidersHorizontal },
            { key: "users", label: t.admin.tabUsers, icon: Users },
            { key: "classrooms", label: t.admin.tabClassrooms, icon: BookOpen },
            { key: "tuition", label: t.admin.tabTuition, icon: Receipt },
            { key: "audit", label: t.admin.tabAudit, icon: History },
          ] as const
        ).map((tabItem) => (
          <button
            key={tabItem.key}
            ref={tab === tabItem.key ? activeTabRef : undefined}
            type="button"
            role="tab"
            aria-selected={tab === tabItem.key}
            tabIndex={tab === tabItem.key ? 0 : -1}
            onClick={() => {
              setTab(tabItem.key);
              setMessage(null);
              setError(null);
            }}
            className={`vibe-segmented-btn shrink-0 ${
              tab === tabItem.key ? "vibe-segmented-btn-active" : ""
            }`}
          >
            <tabItem.icon className="h-3.5 w-3.5" />
            {tabItem.label}
            {tabItem.key === "classrooms" && classRequests.length > 0 && (
              <Badge size="small" variation="warning" className="shrink-0 whitespace-nowrap">
                {classRequests.length}
              </Badge>
            )}
          </button>
        ))}
      </div>

      {message && (
        <Alert variation="success" isDismissible onDismiss={() => setMessage(null)}>
          {message}
        </Alert>
      )}
      {error && (
        <Alert variation="error" isDismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard label={t.admin.totalUsers} value={stats.usersCount} icon={<Users className="h-5 w-5" />} />
            <StatCard
              label={t.admin.classrooms}
              value={classroomsCount}
              icon={<BookOpen className="h-5 w-5" />}
              accentColor={draft.secondaryColor}
            />
            <StatCard
              label={t.admin.ieltsTests}
              value={stats.testsCount}
              icon={<Award className="h-5 w-5" />}
              accentColor={draft.accentColor}
            />
            <StatCard
              label={t.admin.vocabDecks}
              value={stats.vocabDecksCount}
              icon={<Layers className="h-5 w-5" />}
              accentColor="#059669"
            />
            <StatCard
              label={t.admin.localUploads}
              value={stats.storageLabel}
              hint={`${stats.fileCount} ${t.admin.storedFilesUnit}`}
              icon={<HardDrive className="h-5 w-5" />}
              accentColor="#D97706"
            />
            <StatCard
              label={t.admin.driveStorageStatLabel}
              value={stats.driveStorageLabel ?? "0 B"}
              hint={`${stats.driveFileCount ?? 0} ${t.admin.storedFilesUnit}`}
              icon={<Cloud className="h-5 w-5" />}
              accentColor="#2563EB"
            />
          </div>

          <Card variation="outlined" padding="1.25rem">
            <Flex justifyContent="space-between" alignItems="center" wrap="wrap" gap="0.75rem">
              <div>
                <Heading level={5} className="font-bold">
                  {t.admin.activeConfigTitle}
                </Heading>
                <Text fontSize="0.8rem" variation="secondary">
                  {t.admin.activeConfigSub} {draft.brandName}.
                </Text>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/api/admin/backup"
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  <Download className="h-3.5 w-3.5" /> {t.admin.backupDb}
                </a>
                <button
                  type="button"
                  onClick={() => setTab("styling")}
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  <Palette className="h-3.5 w-3.5" /> {t.admin.customizeUi}
                </button>
                <button
                  type="button"
                  onClick={() => setTab("controls")}
                  className="vibe-btn-primary vibe-btn-sm"
                >
                  <Settings className="h-3.5 w-3.5" /> {t.admin.managePolicies}
                </button>
              </div>
            </Flex>
            <Divider marginBlock="1rem" />
            <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="font-bold text-vibe-sub">{t.admin.selfRegLabel}</div>
                <div className="mt-1">
                  <Badge size="small" variation={draft.allowSelfRegistration ? "success" : "error"}>
                    {draft.allowSelfRegistration ? t.admin.enabled : t.admin.disabled}
                  </Badge>
                </div>
              </div>
              <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="font-bold text-vibe-sub">
                  {resolveNavLabel(draft.navVocabLabel, "vocab", locale)}
                </div>
                <div className="mt-1">
                  <Badge size="small" variation={draft.enableVocabSection ? "success" : "error"}>
                    {draft.enableVocabSection ? t.admin.visible : t.admin.hidden}
                  </Badge>
                </div>
              </div>
              <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="font-bold text-vibe-sub">{t.admin.defaultVoiceLabel}</div>
                <div className="mt-1 font-bold text-vibe-ink">
                  {draft.defaultVoiceAccent === "us" ? t.admin.usEnglish : t.admin.ukEnglish}
                </div>
              </div>
              <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="font-bold text-vibe-sub">{t.admin.maxUploadLabel}</div>
                <div className="mt-1 font-mono font-tabular font-bold text-vibe-ink">
                  {draft.maxUploadSizeMb} MB
                </div>
              </div>
            </div>
          </Card>

          <Card variation="outlined" padding="1.25rem">
            <Heading level={5} className="mb-3 font-bold">
              {t.admin.bandTableTitle}
            </Heading>
            <div className="grid gap-4 md:grid-cols-3">
              {bandTables.map((tbl) => (
                <div key={tbl.title} className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                    {tbl.title}
                  </div>
                  <div className="space-y-1 font-mono font-tabular text-xs">
                    {tbl.rows.map((r) => (
                      <div key={r.band} className="flex justify-between">
                        <span>{r.min === r.max ? r.min : `${r.min}–${r.max}`} / 40</span>
                        <strong style={{ color: `color-mix(in srgb, ${draft.primaryColor} 72%, var(--amplify-colors-font-primary, #0f172a))` }}>
                          {r.band.toFixed(1)}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: STYLING & BRANDING */}
      {tab === "styling" && (
        <div className="grid gap-5 lg:grid-cols-5">
          <div className="space-y-5 lg:col-span-3">
            <Card variation="outlined" padding="1.5rem">
              <Heading level={5} className="mb-4 font-bold">
                {t.admin.brandIdentityTitle}
              </Heading>
              <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
                <TextField
                  label={t.admin.brandName}
                  maxLength={40}
                  value={draft.brandName}
                  onChange={(e) => updateField("brandName", e.target.value)}
                />
                <TextField
                  label={t.admin.brandTagline}
                  maxLength={60}
                  value={draft.brandTagline}
                  onChange={(e) => updateField("brandTagline", e.target.value)}
                />
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                  <div className="text-xs font-semibold text-vibe-sub">{t.admin.customLogoLabel}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {draft.logoFileId && (
                      <BrandMark
                        brandName={t.admin.customLogoLabel}
                        logoFileId={draft.logoFileId}
                        size="md"
                        className="rounded-lg shadow-none"
                      />
                    )}
                    <label
                      className={`vibe-btn-secondary vibe-btn-sm ${
                        uploadingAsset != null || trimmingLogo || saving
                          ? "pointer-events-none opacity-60"
                          : "cursor-pointer"
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingAsset === "logo" ? t.admin.uploading : draft.logoFileId ? t.admin.replaceLogo : t.admin.uploadLogo}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.svg"
                        className="hidden"
                        disabled={uploadingAsset != null || trimmingLogo || saving}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          void uploadBrandImage("logo", file);
                        }}
                      />
                    </label>
                    {draft.logoFileId && (
                      <button
                        type="button"
                        disabled={uploadingAsset != null || trimmingLogo || saving}
                        onClick={() => void trimExistingLogo()}
                        className="vibe-btn-secondary vibe-btn-sm disabled:opacity-60"
                      >
                        {trimmingLogo ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Crop className="h-3.5 w-3.5" />
                        )}
                        {t.admin.trimLogoBtn}
                      </button>
                    )}
                    {draft.logoFileId && (
                      <button
                        type="button"
                        disabled={uploadingAsset != null || trimmingLogo || saving}
                        onClick={() =>
                          void saveSettings(
                            { logoFileId: null },
                            t.admin.customLogoLabel,
                            t.admin.logoRemovedMsg,
                          )
                        }
                        className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                        aria-label={t.common.delete}
                        title={t.common.delete}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                  <div className="text-xs font-semibold text-vibe-sub">{t.admin.customFaviconLabel}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {draft.faviconFileId && (
                      <BrandMark
                        brandName={t.admin.customFaviconLabel}
                        logoFileId={draft.faviconFileId}
                        size="sm"
                        className="rounded"
                      />
                    )}
                    <label
                      className={`vibe-btn-secondary vibe-btn-sm ${
                        uploadingAsset != null || trimmingLogo || saving
                          ? "pointer-events-none opacity-60"
                          : "cursor-pointer"
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingAsset === "favicon" ? t.admin.uploading : draft.faviconFileId ? t.admin.replaceIcon : t.admin.uploadIcon}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.svg"
                        className="hidden"
                        disabled={uploadingAsset != null || trimmingLogo || saving}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          void uploadBrandImage("favicon", file);
                        }}
                      />
                    </label>
                    {draft.faviconFileId && (
                      <button
                        type="button"
                        disabled={uploadingAsset != null || trimmingLogo || saving}
                        onClick={() =>
                          void saveSettings(
                            { faviconFileId: null },
                            t.admin.customFaviconLabel,
                            t.admin.faviconRemovedMsg,
                          )
                        }
                        className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                        aria-label={t.common.delete}
                        title={t.common.delete}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-3 [&>*]:min-w-0">
                <div className="sm:col-span-2">
                  <TextField
                    label={t.admin.announcementBanner}
                    placeholder={t.admin.announcementPlaceholder}
                    maxLength={300}
                    value={draft.announcementBanner}
                    onChange={(e) => updateField("announcementBanner", e.target.value)}
                  />
                </div>
                <SelectField
                  label={t.admin.toneLabel}
                  value={draft.announcementTone}
                  onChange={(e) => updateField("announcementTone", e.target.value as AnnouncementTone)}
                >
                  <option value="info">{t.admin.toneInfo}</option>
                  <option value="warning">{t.admin.toneWarning}</option>
                  <option value="success">{t.admin.toneSuccess}</option>
                </SelectField>
              </div>
            </Card>

            <Card variation="outlined" padding="1.5rem">
              <Heading level={5} className="mb-3 font-bold">
                {t.admin.colorPaletteTitle}
              </Heading>
              <div className="mb-4 flex flex-wrap gap-2">
                {THEME_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => ({
                        ...prev,
                        primaryColor: p.primary,
                        secondaryColor: p.secondary,
                        accentColor: p.accent,
                      }));
                      setMessage(null);
                    }}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    <span className="flex -space-x-1">
                      <span className="h-3.5 w-3.5 rounded-full border border-vibe-surface" style={{ backgroundColor: p.primary }} />
                      <span className="h-3.5 w-3.5 rounded-full border border-vibe-surface" style={{ backgroundColor: p.secondary }} />
                      <span className="h-3.5 w-3.5 rounded-full border border-vibe-surface" style={{ backgroundColor: p.accent }} />
                    </span>
                    {p.name}
                  </button>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                {(
                  [
                    { key: "primaryColor", label: t.admin.primaryColor },
                    { key: "secondaryColor", label: t.admin.secondaryColor },
                    { key: "accentColor", label: t.admin.accentColor },
                  ] as const
                ).map((c) => (
                  <div key={c.key} className="min-w-0">
                    <label
                      htmlFor={`admin-brand-color-${c.key}`}
                      className="mb-1.5 block text-xs font-semibold text-vibe-sub"
                    >
                      {c.label}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label={c.label}
                        value={draft[c.key]}
                        onChange={(e) => updateField(c.key, e.target.value.toUpperCase())}
                        className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-vibe-border-strong bg-transparent p-0.5"
                      />
                      <input
                        id={`admin-brand-color-${c.key}`}
                        type="text"
                        value={draft[c.key]}
                        onChange={(e) => updateField(c.key, e.target.value)}
                        className="vibe-input font-mono font-bold uppercase"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="min-w-0">
                  <SelectField
                    label={t.admin.borderRadius}
                    value={draft.borderRadius}
                    onChange={(e) => updateField("borderRadius", e.target.value as BorderRadiusPreset)}
                  >
                    <option value="sharp">{t.admin.radiusSharp}</option>
                    <option value="rounded">{t.admin.radiusRounded}</option>
                    <option value="pill">{t.admin.radiusPill}</option>
                  </SelectField>
                </div>
                <div className="min-w-0">
                  <SelectField
                    label={t.admin.fontScale}
                    value={draft.fontScale}
                    onChange={(e) => updateField("fontScale", e.target.value as FontScalePreset)}
                  >
                    <option value="compact">{t.admin.scaleCompact}</option>
                    <option value="default">{t.admin.scaleDefault}</option>
                    <option value="comfortable">{t.admin.scaleComfortable}</option>
                  </SelectField>
                </div>
                <div className="min-w-0">
                  <SelectField
                    label={t.admin.colorMode}
                    value={draft.defaultColorMode}
                    onChange={(e) => updateField("defaultColorMode", e.target.value as DefaultColorMode)}
                  >
                    <option value="light">{t.admin.modeLight}</option>
                    <option value="dark">{t.admin.modeDark}</option>
                    <option value="system">{t.admin.modeSystem}</option>
                  </SelectField>
                </div>
              </div>
            </Card>

            <Flex justifyContent="space-between" wrap="wrap" gap="0.75rem">
              <Button type="button" onClick={() => setResetConfirmOpen(true)} isDisabled={saving}>
                <RotateCcw className="mr-1.5 h-4 w-4" /> {t.admin.resetAllDefaults}
              </Button>
              <Button
                type="button"
                variation="primary"
                isLoading={saving}
                onClick={() =>
                  saveSettings(
                    {
                      brandName: draft.brandName,
                      brandTagline: draft.brandTagline,
                      announcementBanner: draft.announcementBanner,
                      announcementTone: draft.announcementTone,
                      primaryColor: draft.primaryColor,
                      secondaryColor: draft.secondaryColor,
                      accentColor: draft.accentColor,
                      borderRadius: draft.borderRadius,
                      fontScale: draft.fontScale,
                      defaultColorMode: draft.defaultColorMode,
                    },
                    t.admin.tabStyling,
                  )
                }
              >
                <Save className="mr-1.5 h-4 w-4" /> {t.admin.saveStylingLive}
              </Button>
            </Flex>
          </div>

          {/* Live Preview Card */}
          <div className="lg:col-span-2">
            <Card variation="outlined" padding="1.25rem" className="sticky top-20">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-sub">
                  {t.admin.liveThemePreview}
                </span>
                <span className="text-[11px] font-medium text-vibe-dim">
                  {previewFontScaleLabel} · {previewBorderRadiusLabel}
                </span>
              </div>

              <div
                className="overflow-hidden border border-vibe-border bg-vibe-canvas shadow-sm"
                style={{ borderRadius: previewRadius }}
              >
                {draft.announcementBanner.trim() && (
                  <div className={`flex items-center gap-1.5 border-b px-3 py-1.5 text-[11px] font-semibold ${previewToneClass}`}>
                    <Megaphone className="h-3 w-3 shrink-0" />
                    <span className="truncate">{draft.announcementBanner}</span>
                  </div>
                )}

                <div className="space-y-3 p-4">
                  <div
                    className="flex justify-center px-3 pb-1"
                    style={
                      {
                        "--vibe-primary": draft.primaryColor,
                      } as React.CSSProperties
                    }
                  >
                    <BrandLockup
                      brandName={draft.brandName || "VibeLMS"}
                      brandTagline={draft.brandTagline || DEFAULT_SITE_SETTINGS.brandTagline}
                      logoFileId={draft.logoFileId}
                      size="sm"
                    />
                  </div>
                  <div className="mx-3 border-b border-vibe-border/70" />

                  <div className="space-y-1">
                    <div
                      className="flex items-center gap-2 px-3 py-2 text-xs font-bold"
                      style={{
                        backgroundColor: `${draft.primaryColor}1F`,
                        color: `color-mix(in srgb, ${draft.primaryColor} 72%, var(--amplify-colors-font-primary, #0f172a))`,
                        borderRadius: previewRadius,
                      }}
                    >
                      <LayoutDashboard className="h-3.5 w-3.5" />
                      {resolveNavLabel(draft.navDashboardLabel, "dashboard", locale)}
                    </div>
                    <div className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-vibe-sub">
                      <Award className="h-3.5 w-3.5" />
                      {resolveNavLabel(draft.navIeltsLabel, "ielts", locale)}
                    </div>
                    <div className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-vibe-sub">
                      <Layers className="h-3.5 w-3.5" />
                      {resolveNavLabel(draft.navVocabLabel, "vocab", locale)}
                    </div>
                  </div>

                  <div
                    className="border border-vibe-border bg-vibe-surface p-3"
                    style={{ borderRadius: previewRadius }}
                  >
                    <div className="text-xs font-bold text-vibe-ink">{t.admin.sampleCardTitle}</div>
                    <p className="mt-1 text-[11px] text-vibe-sub">
                      {t.admin.sampleCardDesc}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <span
                        className="rounded px-2 py-0.5 text-[10px] font-bold text-white"
                        style={{ backgroundColor: draft.secondaryColor }}
                      >
                        {t.admin.secondaryBadge}
                      </span>
                      <span
                        className="rounded px-2 py-0.5 text-[10px] font-bold text-white"
                        style={{ backgroundColor: draft.accentColor }}
                      >
                        {t.admin.accentBadge}
                      </span>
                    </div>
                    <div className="mt-3">
                      <div
                        aria-hidden="true"
                        className="w-full px-3 py-1.5 text-center text-xs font-bold text-white select-none"
                        style={{
                          backgroundColor: draft.primaryColor,
                          borderRadius: previewRadius,
                        }}
                      >
                        {t.admin.primaryBtn}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 3: SECTION NAMES */}
      {tab === "sections" && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card variation="outlined" padding="1.5rem" className="lg:col-span-2">
            <Heading level={5} className="mb-1 font-bold">
              {t.admin.sectionNamesTitle}
            </Heading>
            <Text fontSize="0.8rem" variation="secondary" className="mb-2 block">
              {t.admin.sectionNamesSub}
            </Text>
            <p className="mb-4 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 text-xs text-vibe-sub">
              {t.admin.sectionNamesCrossLocaleNote}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {NAV_FIELDS.map((f) => (
                <div key={f.key}>
                  <TextField
                    label={`${t.nav[f.navKey]} (${f.route})`}
                    maxLength={32}
                    value={draft[f.key]}
                    onChange={(e) => updateField(f.key, e.target.value)}
                  />
                </div>
              ))}
            </div>
            <Flex justifyContent="space-between" marginTop="1.5rem" wrap="wrap" gap="0.75rem">
              <Button
                type="button"
                onClick={() => {
                  setDraft((prev) => ({
                    ...prev,
                    navDashboardLabel: DEFAULT_SITE_SETTINGS.navDashboardLabel,
                    navScheduleLabel: DEFAULT_SITE_SETTINGS.navScheduleLabel,
                    navClassroomsLabel: DEFAULT_SITE_SETTINGS.navClassroomsLabel,
                    navExercisesLabel: DEFAULT_SITE_SETTINGS.navExercisesLabel,
                    navGradingLabel: DEFAULT_SITE_SETTINGS.navGradingLabel,
                    navIeltsLabel: DEFAULT_SITE_SETTINGS.navIeltsLabel,
                    navVocabLabel: DEFAULT_SITE_SETTINGS.navVocabLabel,
                    navMaterialsLabel: DEFAULT_SITE_SETTINGS.navMaterialsLabel,
                    navAdminLabel: DEFAULT_SITE_SETTINGS.navAdminLabel,
                  }));
                }}
              >
                <RotateCcw className="mr-1.5 h-4 w-4" /> {t.admin.restoreDefaultLabels}
              </Button>
              <Button
                type="button"
                variation="primary"
                isLoading={saving}
                onClick={() =>
                  saveSettings(
                    {
                      navDashboardLabel: draft.navDashboardLabel,
                      navScheduleLabel: draft.navScheduleLabel,
                      navClassroomsLabel: draft.navClassroomsLabel,
                      navExercisesLabel: draft.navExercisesLabel,
                      navGradingLabel: draft.navGradingLabel,
                      navIeltsLabel: draft.navIeltsLabel,
                      navVocabLabel: draft.navVocabLabel,
                      navMaterialsLabel: draft.navMaterialsLabel,
                      navAdminLabel: draft.navAdminLabel,
                    },
                    t.admin.tabSections,
                  )
                }
              >
                <Save className="mr-1.5 h-4 w-4" /> {t.admin.saveSectionNames}
              </Button>
            </Flex>
          </Card>

          <Card variation="outlined" padding="1.25rem">
            <div className="mb-3 text-[11px] font-bold uppercase tracking-wider text-vibe-sub">
              {t.admin.sidebarPreview}
            </div>
            <div className="space-y-1 rounded-xl border border-vibe-border bg-vibe-canvas p-3">
              {NAV_FIELDS.map((f, idx) => {
                const Icon = f.icon;
                return (
                  <div
                    key={f.key}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold"
                    style={
                      idx === 0
                        ? {
                            backgroundColor: `${draft.primaryColor}1F`,
                            color: `color-mix(in srgb, ${draft.primaryColor} 72%, var(--amplify-colors-font-primary, #0f172a))`,
                          }
                        : undefined
                    }
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {resolveNavLabel(draft[f.key] || f.defaultLabel, f.navKey, locale)}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 4: LMS CONTROLS & POLICIES */}
      {tab === "controls" && (() => {
        const rawNewCards = Number(defaultNewCardsInput.trim());
        const defaultNewCardsInvalid =
          !defaultNewCardsInput.trim() ||
          !Number.isFinite(rawNewCards) ||
          rawNewCards < 1 ||
          rawNewCards > 200;
        const rawMaxUpload = Number(maxUploadSizeInput.trim());
        const maxUploadInvalid =
          !maxUploadSizeInput.trim() ||
          !Number.isFinite(rawMaxUpload) ||
          rawMaxUpload < 1 ||
          rawMaxUpload > 200;
        const parsedNewCards = clampSettingInt(
          defaultNewCardsInput,
          1,
          200,
          savedSettings.defaultNewCardsPerDay,
        );
        const parsedMaxUpload = clampSettingInt(
          maxUploadSizeInput,
          1,
          200,
          savedSettings.maxUploadSizeMb,
        );
        const generalDirty =
          draft.allowSelfRegistration !== savedSettings.allowSelfRegistration ||
          draft.defaultJoinEnabled !== savedSettings.defaultJoinEnabled ||
          draft.enableVocabSection !== savedSettings.enableVocabSection ||
          draft.enableIeltsPracticeMode !== savedSettings.enableIeltsPracticeMode ||
          draft.enableExamNotes !== savedSettings.enableExamNotes ||
          draft.enableAudioTranscription !== savedSettings.enableAudioTranscription ||
          draft.enableSpeakerDiarization !== savedSettings.enableSpeakerDiarization ||
          parsedNewCards !== Number(savedSettings.defaultNewCardsPerDay) ||
          draft.defaultVoiceAccent !== savedSettings.defaultVoiceAccent ||
          draft.timezone !== savedSettings.timezone;

        const storageDirty = parsedMaxUpload !== Number(savedSettings.maxUploadSizeMb);
        const emailDirty =
          draft.emailVerificationMode !== savedSettings.emailVerificationMode ||
          emailTemplatesDirty;
        const maintenanceDirty = draft.maintenanceMessage !== savedSettings.maintenanceMessage;

        const enabledFeatureCount = [
          draft.enableVocabSection,
          draft.enableIeltsPracticeMode,
          draft.enableExamNotes,
          draft.enableAudioTranscription,
          draft.enableAudioTranscription && draft.enableSpeakerDiarization,
        ].filter(Boolean).length;

        const storageSummary =
          initialDriveStatus?.connected && initialDriveStatus.enabled
            ? t.admin.driveReadySummary
            : t.admin.localLimitSummary.replace("{mb}", String(parsedMaxUpload));

        const controlNavItems: Array<{
          key: ControlsSection;
          label: string;
          sub: string;
          icon: typeof SlidersHorizontal;
          summary: string;
          dirty: boolean;
        }> = [
          {
            key: "general",
            label: t.admin.controlsNavGeneral,
            sub: t.admin.controlsNavGeneralSub,
            icon: SlidersHorizontal,
            summary: t.admin.featuresActiveSummary
              .replace("{active}", String(enabledFeatureCount))
              .replace("{total}", "5"),
            dirty: generalDirty,
          },
          {
            key: "storage",
            label: t.admin.controlsNavStorage,
            sub: t.admin.controlsNavStorageSub,
            icon: HardDrive,
            summary: storageSummary,
            dirty: storageDirty,
          },
          {
            key: "email",
            label: t.admin.controlsNavEmail,
            sub: t.admin.controlsNavEmailSub,
            icon: Mail,
            summary: smtpStatus.configured
              ? t.admin.emailConnectedSummary
              : t.admin.emailNotSetSummary,
            dirty: emailDirty,
          },
          {
            key: "maintenance",
            label: t.admin.controlsNavMaintenance,
            sub: t.admin.controlsNavMaintenanceSub,
            icon: Wrench,
            summary: draft.maintenanceMessage.trim()
              ? t.admin.maintenanceActiveBadge
              : t.admin.maintenanceInactiveBadge,
            dirty: maintenanceDirty,
          },
        ];

        const controlNavKeys: readonly ControlsSection[] = controlNavItems.map((item) => item.key);

        return (
          <div className="space-y-4">
            {/* Mobile / Tablet Sub-Section Switcher */}
            <div
              role="tablist"
              aria-label={t.admin.tabControls}
              onKeyDown={(e) =>
                handleTabListKeyDown(e, controlNavKeys, controlsSection, (nextSection) => {
                  setControlsSection(nextSection);
                  setMessage(null);
                  setError(null);
                })
              }
              className="vibe-segmented flex overflow-x-auto lg:hidden"
            >
              {controlNavItems.map((item) => {
                const Icon = item.icon;
                const active = controlsSection === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    onClick={() => {
                      setControlsSection(item.key);
                      setMessage(null);
                      setError(null);
                    }}
                    className={`vibe-segmented-btn shrink-0 ${
                      active ? "vibe-segmented-btn-active" : ""
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                    {item.dirty && (
                      <span
                        className="h-2 w-2 rounded-full bg-amber-500"
                        aria-label={t.admin.unsavedChangesBadge}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
              {/* Desktop Vertical Sub-Navigation Rail */}
              <Card variation="outlined" padding="0.625rem" className="hidden lg:sticky lg:top-20 lg:block">
                <nav aria-label={t.admin.tabControls} className="space-y-1">
                  {controlNavItems.map((item) => {
                    const Icon = item.icon;
                    const active = controlsSection === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        aria-current={active ? "page" : undefined}
                        onClick={() => {
                          setControlsSection(item.key);
                          setMessage(null);
                          setError(null);
                        }}
                        className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                          active
                            ? "vibe-nav-active shadow-2xs"
                            : "text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink"
                        }`}
                      >
                        <Icon
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            active ? "text-vibe-brand" : "text-vibe-dim"
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`truncate text-sm font-bold ${
                                active ? "text-vibe-brand" : "text-vibe-ink"
                              }`}
                            >
                              {item.label}
                            </span>
                            {item.dirty && (
                              <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                {t.admin.unsavedChangesBadge}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-vibe-sub">
                            {item.sub}
                          </div>
                          <div className="mt-1 font-tabular text-[11px] font-semibold text-vibe-dim">
                            {item.summary}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </nav>
              </Card>

              {/* Sub-Section Content (kept mounted via CSS hidden so tab switches preserve unsaved edits) */}
              <div className="min-w-0">
                {/* SUB-SECTION 1: ACCESS & LEARNING */}
                <div className={controlsSection === "general" ? "space-y-5" : "hidden"}>
                    <Card variation="outlined" padding="1.5rem">
                      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <Heading level={5} className="font-bold">
                            {t.admin.controlsAccessCardTitle}
                          </Heading>
                          <Text fontSize="0.8rem" variation="secondary" className="mt-0.5 block">
                            {t.admin.controlsAccessCardSub}
                          </Text>
                        </div>
                        {generalDirty && (
                          <Badge size="small" variation="warning" className="shrink-0 whitespace-nowrap">
                            {t.admin.unsavedChangesBadge}
                          </Badge>
                        )}
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                          <SwitchField
                            label={t.admin.allowSelfReg}
                            labelPosition="end"
                            isChecked={draft.allowSelfRegistration}
                            onChange={(e) => updateField("allowSelfRegistration", e.target.checked)}
                          />
                        </div>
                        <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                          <SwitchField
                            label={t.admin.enableJoinNewClasses}
                            labelPosition="end"
                            isChecked={draft.defaultJoinEnabled}
                            onChange={(e) => updateField("defaultJoinEnabled", e.target.checked)}
                          />
                        </div>
                      </div>
                    </Card>

                    <Card variation="outlined" padding="1.5rem">
                      <div className="mb-4">
                        <Heading level={5} className="font-bold">
                          {t.admin.controlsLearningCardTitle}
                        </Heading>
                        <Text fontSize="0.8rem" variation="secondary" className="mt-0.5 block">
                          {t.admin.controlsLearningCardSub}
                        </Text>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                          <SwitchField
                            label={t.admin.enableVocabToggle}
                            labelPosition="end"
                            isChecked={draft.enableVocabSection}
                            onChange={(e) => updateField("enableVocabSection", e.target.checked)}
                          />
                        </div>
                        <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                          <SwitchField
                            label={t.admin.enablePracticeToggle}
                            labelPosition="end"
                            isChecked={draft.enableIeltsPracticeMode}
                            onChange={(e) => updateField("enableIeltsPracticeMode", e.target.checked)}
                          />
                        </div>
                        <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                          <SwitchField
                            label={t.admin.enableNotesToggle}
                            labelPosition="end"
                            isChecked={draft.enableExamNotes}
                            onChange={(e) => updateField("enableExamNotes", e.target.checked)}
                          />
                        </div>
                        <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                          <SwitchField
                            label={t.admin.enableTranscriptionToggle}
                            labelPosition="end"
                            isChecked={draft.enableAudioTranscription}
                            onChange={(e) => updateField("enableAudioTranscription", e.target.checked)}
                          />
                        </div>
                        <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
                          <SwitchField
                            label={t.admin.enableSpeakerLabelsToggle}
                            labelPosition="end"
                            isDisabled={!draft.enableAudioTranscription}
                            isChecked={draft.enableAudioTranscription && draft.enableSpeakerDiarization}
                            onChange={(e) => updateField("enableSpeakerDiarization", e.target.checked)}
                          />
                        </div>
                      </div>

                      <Divider marginBlock="1.25rem" />

                      <div className="grid items-end gap-4 sm:grid-cols-2 [&>*]:min-w-0">
                        <TextField
                          label={t.admin.defaultNewCardsLabel}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={200}
                          hasError={defaultNewCardsInvalid}
                          errorMessage={
                            defaultNewCardsInvalid
                              ? `${t.admin.defaultNewCardsLabel}: 1–200`
                              : undefined
                          }
                          value={defaultNewCardsInput}
                          onChange={(e) => {
                            setDefaultNewCardsInput(e.target.value);
                            setMessage(null);
                            setError(null);
                          }}
                          onBlur={() => {
                            const clamped = clampSettingInt(
                              defaultNewCardsInput,
                              1,
                              200,
                              savedSettings.defaultNewCardsPerDay,
                            );
                            setDefaultNewCardsInput(String(clamped));
                            updateField("defaultNewCardsPerDay", clamped);
                          }}
                        />
                        <SelectField
                          label={t.admin.defaultVoiceInputLabel}
                          value={draft.defaultVoiceAccent}
                          onChange={(e) =>
                            updateField("defaultVoiceAccent", e.target.value as DefaultVoiceAccent)
                          }
                        >
                          <option value="gb">{t.admin.ukEnglish}</option>
                          <option value="us">{t.admin.usEnglish}</option>
                        </SelectField>
                      </div>

                      <div className="mt-4 max-w-md">
                        <SelectField
                          label={t.admin.timezoneLabel}
                          descriptiveText={t.admin.timezoneSub}
                          value={draft.timezone}
                          onChange={(e) => updateField("timezone", e.target.value)}
                        >
                          {timezoneOptions.map((tz) => (
                            <option key={tz} value={tz}>
                              {TIMEZONE_LABELS[tz]?.[locale] ?? tz}
                            </option>
                          ))}
                        </SelectField>
                      </div>

                      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
                        <Button
                          type="button"
                          variation="primary"
                          isLoading={saving}
                          onClick={() => {
                            const clamped = clampSettingInt(
                              defaultNewCardsInput,
                              1,
                              200,
                              savedSettings.defaultNewCardsPerDay,
                            );
                            setDefaultNewCardsInput(String(clamped));
                            void saveSettings(
                              {
                                allowSelfRegistration: draft.allowSelfRegistration,
                                defaultJoinEnabled: draft.defaultJoinEnabled,
                                enableVocabSection: draft.enableVocabSection,
                                enableIeltsPracticeMode: draft.enableIeltsPracticeMode,
                                enableExamNotes: draft.enableExamNotes,
                                enableAudioTranscription: draft.enableAudioTranscription,
                                enableSpeakerDiarization: draft.enableSpeakerDiarization,
                                defaultNewCardsPerDay: clamped,
                                defaultVoiceAccent: draft.defaultVoiceAccent,
                                timezone: draft.timezone,
                              },
                              t.admin.controlsNavGeneral,
                            );
                          }}
                        >
                          <Save className="mr-1.5 h-4 w-4" />
                          {t.admin.saveSectionBtn}
                        </Button>
                      </div>
                    </Card>
                </div>

                {/* SUB-SECTION 2: STORAGE & UPLOADS */}
                <div className={controlsSection === "storage" ? "space-y-5" : "hidden"}>
                    <Card variation="outlined" padding="1.5rem">
                      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <HardDrive className="h-4 w-4 text-vibe-secondary" />
                            <Heading level={5} className="font-bold">
                              {t.admin.controlsStorageCardTitle}
                            </Heading>
                          </div>
                          <Text fontSize="0.8rem" variation="secondary" className="mt-0.5 block">
                            {t.admin.controlsStorageCardSub}
                          </Text>
                        </div>
                        {storageDirty && (
                          <Badge size="small" variation="warning" className="shrink-0 whitespace-nowrap">
                            {t.admin.unsavedChangesBadge}
                          </Badge>
                        )}
                      </div>

                      <div className="max-w-md">
                        <TextField
                          label={t.admin.maxUploadInputLabel}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={200}
                          descriptiveText={t.admin.maxUploadInputHint}
                          hasError={maxUploadInvalid}
                          errorMessage={
                            maxUploadInvalid
                              ? `${t.admin.maxUploadInputLabel}: 1–200`
                              : undefined
                          }
                          value={maxUploadSizeInput}
                          onChange={(e) => {
                            setMaxUploadSizeInput(e.target.value);
                            setMessage(null);
                            setError(null);
                          }}
                          onBlur={() => {
                            const clamped = clampSettingInt(
                              maxUploadSizeInput,
                              1,
                              200,
                              savedSettings.maxUploadSizeMb,
                            );
                            setMaxUploadSizeInput(String(clamped));
                            updateField("maxUploadSizeMb", clamped);
                          }}
                        />
                      </div>

                      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
                        <Button
                          type="button"
                          variation="primary"
                          isLoading={saving}
                          onClick={() => {
                            const clamped = clampSettingInt(
                              maxUploadSizeInput,
                              1,
                              200,
                              savedSettings.maxUploadSizeMb,
                            );
                            setMaxUploadSizeInput(String(clamped));
                            void saveSettings(
                              { maxUploadSizeMb: clamped },
                              t.admin.controlsStorageCardTitle,
                            );
                          }}
                        >
                          <Save className="mr-1.5 h-4 w-4" />
                          {t.admin.saveSectionBtn}
                        </Button>
                      </div>
                    </Card>

                    {initialDriveStatus && visitedStorage && (
                      <GoogleDriveSettingsCard
                        initialDrive={initialDriveStatus}
                        callbackUrl={driveCallbackUrl}
                        initialNotice={initialDriveNotice}
                      />
                    )}

                    {controlsSection === "storage" && <AdminStorageOpsCard />}
                </div>

                {/* SUB-SECTION 3: EMAIL & TEMPLATES */}
                <div className={controlsSection === "email" ? "space-y-5" : "hidden"}>
                    <Card variation="outlined" padding="1.5rem">
                      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <Mail className="h-4 w-4 text-vibe-secondary" />
                            <Heading level={5} className="font-bold">
                              {t.admin.emailSectionTitle}
                            </Heading>
                          </div>
                          <Text fontSize="0.8rem" variation="secondary" className="mt-0.5 block">
                            {t.admin.controlsEmailPolicySub}
                          </Text>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {emailDirty && (
                            <Badge size="small" variation="warning" className="shrink-0 whitespace-nowrap">
                              {t.admin.unsavedChangesBadge}
                            </Badge>
                          )}
                          <Badge
                            size="small"
                            variation={smtpStatus.configured ? "success" : "warning"}
                            className="shrink-0 whitespace-nowrap"
                          >
                            {smtpStatus.configured
                              ? t.admin.smtpConfiguredBadge
                              : t.admin.smtpNotConfiguredBadge}
                          </Badge>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <div className="space-y-1.5">
                          <div className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                            <div className="min-w-0">
                              <SelectField
                                label={t.admin.emailVerificationModeLabel}
                                value={draft.emailVerificationMode}
                                onChange={(e) =>
                                  updateField(
                                    "emailVerificationMode",
                                    e.target.value as EmailVerificationMode,
                                  )
                                }
                              >
                                <option value="off">{t.admin.emailVerifyOff}</option>
                                <option value="soft">{t.admin.emailVerifySoft}</option>
                                <option value="strict">{t.admin.emailVerifyStrict}</option>
                              </SelectField>
                            </div>
                            <Button
                              type="button"
                              variation="primary"
                              isLoading={saving}
                              onClick={() =>
                                saveSettings(
                                  { emailVerificationMode: draft.emailVerificationMode },
                                  t.admin.emailSectionTitle,
                                )
                              }
                            >
                              <Save className="mr-1.5 h-4 w-4" />
                              {t.admin.saveSectionBtn}
                            </Button>
                          </div>
                          <p className="text-xs text-vibe-dim">
                            {t.admin.emailVerificationModeHint}
                          </p>
                        </div>

                        <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 text-xs text-vibe-sub">
                          {smtpStatus.configured
                            ? t.admin.smtpSenderInfo
                                .replace("{from}", smtpStatus.from ?? "")
                                .replace("{host}", `${smtpStatus.host ?? ""}:${smtpStatus.port ?? ""}`)
                            : t.admin.smtpNotConfiguredHint}
                        </div>

                        <Divider />

                        <div className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                          <div className="min-w-0">
                            <TextField
                              label={t.admin.testEmailRecipientLabel}
                              type="email"
                              inputMode="email"
                              enterKeyHint="send"
                              placeholder="admin@example.com"
                              value={testEmailTo}
                              onChange={(e) => setTestEmailTo(e.target.value)}
                            />
                          </div>
                          <Button
                            type="button"
                            isLoading={sendingTestEmail}
                            isDisabled={!smtpStatus.configured}
                            onClick={sendTestEmail}
                          >
                            <Send className="mr-1.5 h-4 w-4" />
                            {t.admin.sendTestEmailBtn}
                          </Button>
                        </div>
                      </div>
                    </Card>

                    {visitedEmail && (
                      <EmailTemplatesEditor
                        initialTemplatesJson={savedSettings.emailTemplatesJson}
                        brandName={draft.brandName}
                        primaryColor={draft.primaryColor}
                        saving={saving}
                        onDirtyChange={setEmailTemplatesDirty}
                        onSave={async (json) => {
                          const ok = await saveSettings(
                            { emailTemplatesJson: json },
                            t.admin.emailTemplatesTitle,
                          );
                          if (ok) {
                            setEmailTemplatesDirty(false);
                          }
                        }}
                      />
                    )}
                </div>

                {/* SUB-SECTION 4: SYSTEM & MAINTENANCE */}
                <div className={controlsSection === "maintenance" ? "space-y-5" : "hidden"}>
                    <Card variation="outlined" padding="1.5rem">
                      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <Megaphone className="h-4 w-4 text-vibe-secondary" />
                            <Heading level={5} className="font-bold">
                              {t.admin.controlsMaintenanceCardTitle}
                            </Heading>
                          </div>
                          <Text fontSize="0.8rem" variation="secondary" className="mt-0.5 block">
                            {t.admin.controlsMaintenanceCardSub}
                          </Text>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {maintenanceDirty && (
                            <Badge size="small" variation="warning" className="shrink-0 whitespace-nowrap">
                              {t.admin.unsavedChangesBadge}
                            </Badge>
                          )}
                          <Badge
                            size="small"
                            variation={draft.maintenanceMessage.trim() ? "warning" : undefined}
                            className="shrink-0 whitespace-nowrap"
                          >
                            {draft.maintenanceMessage.trim()
                              ? t.admin.maintenanceActiveBadge
                              : t.admin.maintenanceInactiveBadge}
                          </Badge>
                        </div>
                      </div>

                      <TextAreaField
                        label={t.admin.maintenanceNoticeLabel}
                        rows={3}
                        maxLength={400}
                        placeholder={t.admin.maintenancePlaceholder}
                        value={draft.maintenanceMessage}
                        onChange={(e) => updateField("maintenanceMessage", e.target.value)}
                      />

                      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-4">
                        <Button
                          type="button"
                          isDisabled={saving || (!draft.maintenanceMessage.trim() && !savedSettings.maintenanceMessage.trim())}
                          onClick={() => {
                            void saveSettings(
                              { maintenanceMessage: "" },
                              t.admin.controlsMaintenanceCardTitle,
                              t.admin.maintenanceClearedMsg,
                            );
                          }}
                        >
                          {t.admin.clearNoticeBtn}
                        </Button>
                        <Button
                          type="button"
                          variation="primary"
                          isLoading={saving}
                          onClick={() =>
                            saveSettings(
                              { maintenanceMessage: draft.maintenanceMessage },
                              t.admin.controlsMaintenanceCardTitle,
                              draft.maintenanceMessage.trim()
                                ? undefined
                                : t.admin.maintenanceClearedMsg,
                            )
                          }
                        >
                          <Save className="mr-1.5 h-4 w-4" />
                          {t.admin.saveSectionBtn}
                        </Button>
                      </div>
                    </Card>

                    <Card
                      variation="outlined"
                      padding="1.5rem"
                      className="border-red-200 dark:border-red-900/50"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            <Heading level={5} className="font-bold text-red-700 dark:text-red-400">
                              {t.admin.controlsDangerZoneTitle}
                            </Heading>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-vibe-sub">
                            {t.admin.controlsDangerZoneSub}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variation="destructive"
                          isDisabled={saving}
                          onClick={() => setResetConfirmOpen(true)}
                        >
                          <RotateCcw className="mr-1.5 h-4 w-4" />
                          {t.admin.resetAllDefaults}
                        </Button>
                      </div>
                    </Card>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB 5: USERS */}
      {tab === "users" && (
        <AdminUsersClient
          initialUsers={initialUsers}
          classrooms={classrooms}
          currentAdminId={currentAdminId}
        />
      )}

      {/* TAB 6: CLASSROOMS */}
      {tab === "classrooms" && (
        <div className="space-y-5">
          <ClassRequestsCard
            title={t.admin.classRequestsTitle}
            subtitle={t.admin.classRequestsSub}
            emptyText={t.admin.noClassRequests}
            requests={classRequests}
            busyId={requestBusyId}
            onDecide={decideClassRequest}
          />

          <Card variation="outlined" padding="0" className="overflow-hidden">
            {/* Mobile classroom cards */}
            <div className="divide-y divide-vibe-border md:hidden">
              {classrooms.map((c) => (
                <div key={c.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-vibe-ink">{c.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-vibe-dim">
                        <span>{c.levelLabel}</span>
                        {c.isIeltsClass && (
                          <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                            IELTS
                          </Badge>
                        )}
                      </div>
                    </div>
                    <code className="shrink-0 whitespace-nowrap rounded-md border border-vibe-border bg-vibe-canvas px-2 py-0.5 font-mono font-tabular text-xs font-bold tracking-wide text-vibe-ink">
                      {c.joinCode}
                    </code>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      size="small"
                      variation={c.isArchived ? "error" : "success"}
                      className="shrink-0 whitespace-nowrap"
                    >
                      {c.isArchived ? t.admin.archived : t.admin.active}
                    </Badge>
                    <Badge
                      size="small"
                      variation={c.joinEnabled ? "info" : "warning"}
                      className="shrink-0 whitespace-nowrap"
                    >
                      {c.joinEnabled ? t.admin.joinOpen : t.admin.joinLocked}
                    </Badge>
                    <span className="font-tabular text-xs text-vibe-sub">
                      · {c.studentCount} {t.common.students}
                    </span>
                  </div>

                  <div>
                    <select
                      aria-label={`${t.admin.colTeacher} — ${c.title}`}
                      disabled={classroomBusyId === c.id}
                      value={c.teacherId}
                      onChange={(e) => {
                        if (e.target.value && e.target.value !== c.teacherId) {
                          patchClassroom(c.id, { teacherId: e.target.value });
                        }
                      }}
                      className="vibe-select vibe-select-sm font-semibold"
                    >
                      {!activeTeachers.some((u) => u.id === c.teacherId) && (
                        <option value={c.teacherId}>{c.teacherName}</option>
                      )}
                      {activeTeachers.map((teacher) => (
                        <option key={teacher.id} value={teacher.id}>
                          {teacher.name}
                          {teacher.role === "ADMIN" ? ` (${t.roles.ADMIN})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={classroomBusyId === c.id}
                      onClick={() => patchClassroom(c.id, { joinEnabled: !c.joinEnabled })}
                      className="vibe-btn-secondary vibe-btn-sm"
                    >
                      {c.joinEnabled ? (
                        <Lock className="h-3.5 w-3.5" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5" />
                      )}
                      {c.joinEnabled ? t.admin.lockJoin : t.admin.openJoin}
                    </button>
                    <button
                      type="button"
                      disabled={classroomBusyId === c.id}
                      onClick={() => patchClassroom(c.id, { isArchived: !c.isArchived })}
                      className="vibe-btn-secondary vibe-btn-sm"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      {c.isArchived ? t.admin.unarchive : t.admin.archive}
                    </button>
                    <button
                      type="button"
                      disabled={classroomBusyId === c.id}
                      onClick={() => setDeleteClassroomTarget(c)}
                      aria-label={`${t.common.delete} ${c.title}`}
                      title={t.common.delete}
                      className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
            <Table highlightOnHover className="min-w-[780px]">
              <TableHead>
                <TableRow>
                  <TableCell as="th" className="whitespace-nowrap">{t.admin.colClassroom}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap">{t.admin.colTeacher}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap text-center">{t.admin.colStudents}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap">{t.admin.colJoinCode}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap">{t.admin.colStatus}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap text-right">{t.admin.colActions}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {classrooms.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <div className="font-semibold text-vibe-ink">{c.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-vibe-dim">
                        <span>{c.levelLabel}</span>
                        {c.isIeltsClass && (
                          <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                            IELTS
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <select
                        aria-label={`${t.admin.colTeacher} — ${c.title}`}
                        disabled={classroomBusyId === c.id}
                        value={c.teacherId}
                        onChange={(e) => {
                          if (e.target.value && e.target.value !== c.teacherId) {
                            patchClassroom(c.id, { teacherId: e.target.value });
                          }
                        }}
                        className="vibe-select vibe-select-sm min-w-[165px] max-w-[210px] font-semibold"
                      >
                        {!activeTeachers.some((u) => u.id === c.teacherId) && (
                          <option value={c.teacherId}>{c.teacherName}</option>
                        )}
                        {activeTeachers.map((teacher) => (
                          <option key={teacher.id} value={teacher.id}>
                            {teacher.name}
                            {teacher.role === "ADMIN" ? ` (${t.roles.ADMIN})` : ""}
                          </option>
                        ))}
                      </select>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-center font-mono font-tabular text-xs font-semibold">
                      {c.studentCount}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <code className="inline-block whitespace-nowrap rounded-md border border-vibe-border bg-vibe-canvas px-2 py-0.5 font-mono font-tabular text-xs font-bold tracking-wide text-vibe-ink">
                        {c.joinCode}
                      </code>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <div className="flex flex-nowrap items-center gap-1.5">
                        <Badge
                          size="small"
                          variation={c.isArchived ? "error" : "success"}
                          className="shrink-0 whitespace-nowrap"
                        >
                          {c.isArchived ? t.admin.archived : t.admin.active}
                        </Badge>
                        <Badge
                          size="small"
                          variation={c.joinEnabled ? "info" : "warning"}
                          className="shrink-0 whitespace-nowrap"
                        >
                          {c.joinEnabled ? t.admin.joinOpen : t.admin.joinLocked}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <div className="flex flex-nowrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={classroomBusyId === c.id}
                          onClick={() => patchClassroom(c.id, { joinEnabled: !c.joinEnabled })}
                          className="vibe-btn-secondary vibe-btn-sm"
                        >
                          {c.joinEnabled ? (
                            <Lock className="h-3.5 w-3.5" />
                          ) : (
                            <Unlock className="h-3.5 w-3.5" />
                          )}
                          {c.joinEnabled ? t.admin.lockJoin : t.admin.openJoin}
                        </button>
                        <button
                          type="button"
                          disabled={classroomBusyId === c.id}
                          onClick={() => patchClassroom(c.id, { isArchived: !c.isArchived })}
                          className="vibe-btn-secondary vibe-btn-sm"
                        >
                          <Archive className="h-3.5 w-3.5" />
                          {c.isArchived ? t.admin.unarchive : t.admin.archive}
                        </button>
                        <button
                          type="button"
                          disabled={classroomBusyId === c.id}
                          onClick={() => setDeleteClassroomTarget(c)}
                          aria-label={`${t.common.delete} ${c.title}`}
                          title={t.common.delete}
                          className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          </Card>

          <ClassroomDeleteModal
            open={Boolean(deleteClassroomTarget)}
            onClose={() => {
              if (!deletingClassroom) setDeleteClassroomTarget(null);
            }}
            onConfirm={(policy) => void confirmDeleteClassroom(policy)}
            classroomTitle={deleteClassroomTarget?.title ?? ""}
            counts={deleteClassroomTarget?.resourceCounts ?? null}
            busy={deletingClassroom}
          />
        </div>
      )}
      {/* TAB 7: TUITION SLIPS (ADMIN-ONLY) */}
      {tab === "tuition" && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <div>
              <Heading level={5} className="font-bold">
                {t.admin.tuitionTitle}
              </Heading>
              <p className="text-xs text-vibe-sub">{t.admin.tuitionSubtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/admin/tuition" className="vibe-btn-secondary vibe-btn-sm">
                {t.admin.openFullView}
              </Link>
            </div>
          </div>
          <TuitionSlipClient students={tuitionStudents} compact />
        </div>
      )}
      {/* TAB 8: AUDIT LOG */}
      {tab === "audit" && (
        <Card variation="outlined" padding="0" className="overflow-hidden">
          {/* Mobile audit log cards */}
          <div className="divide-y divide-vibe-border md:hidden">
            {auditLogs.length === 0 ? (
              <div className="py-8 text-center text-sm text-vibe-sub">
                {t.admin.noAuditLogs}
              </div>
            ) : (
              auditLogs.map((a) => (
                <div key={a.id} className="space-y-1.5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge size="small" variation="info">
                      {localizeAuditAction(a.action, locale)}
                    </Badge>
                    <span className="font-tabular text-[11px] text-vibe-dim">
                      {new Date(a.createdAt).toLocaleString(
                        locale === "vi" ? "vi-VN" : "en-US",
                        mounted ? undefined : { timeZone: "UTC" },
                      )}
                    </span>
                  </div>
                  <div className="break-all text-xs font-semibold text-vibe-ink">{a.actorEmail}</div>
                  <div className="break-all text-[11px] text-vibe-sub">
                    {localizeAuditTarget(a.target, locale)}
                  </div>
                  {a.details && <div className="break-words text-xs text-vibe-sub">{a.details}</div>}
                </div>
              ))
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
          <Table highlightOnHover className="min-w-[680px]">
            <TableHead>
              <TableRow>
                <TableCell as="th" className="whitespace-nowrap">{t.admin.colTime}</TableCell>
                <TableCell as="th" className="whitespace-nowrap">{t.admin.colActor}</TableCell>
                <TableCell as="th" className="whitespace-nowrap">{t.admin.colAction}</TableCell>
                <TableCell as="th" className="whitespace-nowrap">{t.admin.colTarget}</TableCell>
                <TableCell as="th" className="whitespace-nowrap">{t.admin.colDetails}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {auditLogs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-sm text-vibe-sub">
                    {t.admin.noAuditLogs}
                  </TableCell>
                </TableRow>
              ) : (
                auditLogs.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="whitespace-nowrap font-tabular text-xs text-vibe-sub">
                      {new Date(a.createdAt).toLocaleString(
                        locale === "vi" ? "vi-VN" : "en-US",
                        mounted ? undefined : { timeZone: "UTC" },
                      )}
                    </TableCell>
                    <TableCell className="text-xs font-semibold">{a.actorEmail}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                        {localizeAuditAction(a.action, locale)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-vibe-ink">
                      {localizeAuditTarget(a.target, locale)}
                    </TableCell>
                    <TableCell className="text-xs text-vibe-sub">{a.details || "—"}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={resetDefaults}
        title={t.admin.resetDefaultsConfirmTitle}
        body={t.admin.resetDefaultsConfirmBody}
        confirmLabel={t.admin.resetAllDefaults}
        busy={saving}
      />
    </div>
  );
}
