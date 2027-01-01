"use client";

import { useEffect, useRef, useState } from "react";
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
  Archive,
  Award,
  BookOpen,
  Calendar,
  Cloud,
  Download,
  ExternalLink,
  FolderOpen,
  GraduationCap,
  HardDrive,
  History,
  Layers,
  LayoutDashboard,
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
  Upload,
  Users,
  ClipboardCheck,
} from "lucide-react";
import { ConfirmDialog, StatCard } from "@/components/ui";
import { AdminUsersClient } from "@/components/admin/AdminUsersClient";
import { EmailTemplatesEditor } from "@/components/admin/EmailTemplatesEditor";
import { GoogleDriveSettingsCard } from "@/components/admin/GoogleDriveSettingsCard";
import { ClassRequestsCard } from "@/components/classrooms/ClassRequestsCard";
import { useLocale } from "@/components/providers/LocaleProvider";
import { compressImageFile } from "@/lib/media/compress";
import type { DriveStatusSummary } from "@/lib/storage/gdrive-config";
import { resolveNavLabel } from "@/lib/i18n/messages";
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
} from "@/lib/settings/schema";
import type { SmtpStatusSummary } from "@/lib/email/mailer";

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
  const [draft, setDraft] = useState<SiteSettings>(initialSettings);
  const [classrooms, setClassrooms] = useState<AdminClassroomRow[]>(initialClassrooms);
  const [classroomBusyId, setClassroomBusyId] = useState<string | null>(null);
  const [deleteClassroomTarget, setDeleteClassroomTarget] = useState<AdminClassroomRow | null>(null);
  const [deletingClassroom, setDeletingClassroom] = useState(false);
  const [classRequests, setClassRequests] = useState<AdminClassRequestRow[]>(initialClassRequests);
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testEmailTo, setTestEmailTo] = useState(adminEmail);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<"logo" | "favicon" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const activeTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ behavior: "auto", inline: "nearest", block: "nearest" });
  }, [tab]);

  async function uploadBrandImage(kind: "logo" | "favicon", file: File | undefined) {
    if (!file) return;
    setUploadingAsset(kind);
    setError(null);
    setMessage(null);
    try {
      const optimized = await compressImageFile(file);
      const fd = new FormData();
      fd.append("file", optimized.file);
      fd.append("category", "IMAGE");
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t.admin.uploadAssetFailed);
        return;
      }
      const field = kind === "logo" ? "logoFileId" : "faviconFileId";
      updateField(field, data.file.id);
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

  function updateField<K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setMessage(null);
    setError(null);
  }

  async function saveSettings(subset?: Partial<SiteSettings>, label = t.admin.tabControls) {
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
        enableVocabSection: draft.enableVocabSection,
        enableIeltsPracticeMode: draft.enableIeltsPracticeMode,
        enableExamNotes: draft.enableExamNotes,
        enableAudioTranscription: draft.enableAudioTranscription,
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
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t.admin.saveSettingsFailed);
        return;
      }
      if (subset) {
        setDraft((prev) => {
          const next = { ...prev };
          for (const key of Object.keys(subset) as Array<keyof SiteSettings>) {
            (next as Record<string, unknown>)[key] = data.settings[key];
          }
          return next;
        });
      } else {
        setDraft(data.settings);
      }
      setMessage(`${label} ${t.admin.settingsSavedSuffix}`);
      router.refresh();
    } catch {
      setError(t.admin.networkSaveError);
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
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reset: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t.admin.resetDefaultsFailed);
        return;
      }
      setDraft(data.settings);
      setMessage(t.admin.defaultsResetMsg);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const activeTeachers = initialUsers.filter(
    (u) => (u.role === "TEACHER" || u.role === "ADMIN") && u.isActive,
  );

  async function patchClassroom(
    classroomId: string,
    patch: { joinEnabled?: boolean; isArchived?: boolean; teacherId?: string },
  ) {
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
        router.refresh();
      } else {
        setError(data.error ?? t.admin.updateClassroomFailed);
      }
    } finally {
      setClassroomBusyId(null);
    }
  }

  async function confirmDeleteClassroom() {
    if (!deleteClassroomTarget) return;
    setDeletingClassroom(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/classrooms/${deleteClassroomTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setClassrooms((prev) => prev.filter((c) => c.id !== deleteClassroomTarget.id));
        setDeleteClassroomTarget(null);
        setMessage(t.admin.classroomDeletedMsg);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? t.classrooms.deleteClassroomError);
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
        setError(data.error ?? t.classrooms.requestActionFailed);
        return;
      }
      setClassRequests((prev) => prev.filter((r) => r.id !== requestId));
      setMessage(
        decision === "APPROVE" ? t.classrooms.requestApprovedMsg : t.classrooms.requestRejectedMsg,
      );
      router.refresh();
    } finally {
      setRequestBusyId(null);
    }
  }

  const previewRadius = RADIUS_PRESET_MAP[draft.borderRadius] ?? "0.875rem";
  const previewToneClass =
    draft.announcementTone === "warning"
      ? "border-amber-300 bg-amber-50 text-amber-900"
      : draft.announcementTone === "success"
        ? "border-emerald-300 bg-emerald-50 text-emerald-900"
        : "border-blue-300 bg-blue-50 text-blue-900";

  return (
    <div className="space-y-6">
      {/* Tab Navigation */}
      <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-vibe-border bg-vibe-surface p-1.5 sm:flex-wrap">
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
            onClick={() => {
              setTab(tabItem.key);
              setMessage(null);
              setError(null);
            }}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold sm:min-h-0 ${
              tab === tabItem.key
                ? "vibe-brand-bg shadow-xs"
                : "text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink"
            }`}
          >
            <tabItem.icon className="h-3.5 w-3.5" />
            {tabItem.label}
            {tabItem.key === "classrooms" && classRequests.length > 0 && (
              <Badge size="small" variation="warning">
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
              value={stats.classroomsCount}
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
              <div className="flex flex-wrap gap-2">
                <a
                  href="/api/admin/backup"
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  <Download className="h-3.5 w-3.5" /> {t.admin.backupDb}
                </a>
                <Button size="small" onClick={() => setTab("styling")}>
                  <Palette className="mr-1.5 h-3.5 w-3.5" /> {t.admin.customizeUi}
                </Button>
                <Button size="small" variation="primary" onClick={() => setTab("controls")}>
                  <Settings className="mr-1.5 h-3.5 w-3.5" /> {t.admin.managePolicies}
                </Button>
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
                <div className="mt-1 font-mono font-bold text-vibe-ink">
                  {draft.defaultVoiceAccent === "us" ? t.admin.usEnglish : t.admin.ukEnglish}
                </div>
              </div>
              <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="font-bold text-vibe-sub">{t.admin.maxUploadLabel}</div>
                <div className="mt-1 font-mono font-bold text-vibe-ink">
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
                  <div className="space-y-1 font-mono text-xs">
                    {tbl.rows.map((r) => (
                      <div key={r.band} className="flex justify-between">
                        <span>{r.min === r.max ? r.min : `${r.min}–${r.max}`} / 40</span>
                        <strong style={{ color: `color-mix(in srgb, ${draft.primaryColor} 72%, var(--vibe-ink))` }}>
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
              <div className="grid gap-4 sm:grid-cols-2">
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
                      <img
                        src={`/api/files/${draft.logoFileId}`}
                        alt={t.admin.customLogoLabel}
                        className="h-9 w-9 rounded-lg border border-vibe-border bg-white object-contain p-0.5"
                      />
                    )}
                    <label className="vibe-btn-secondary vibe-btn-sm cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingAsset === "logo" ? t.admin.uploading : draft.logoFileId ? t.admin.replaceLogo : t.admin.uploadLogo}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.svg"
                        className="hidden"
                        disabled={uploadingAsset != null}
                        onChange={(e) => uploadBrandImage("logo", e.target.files?.[0])}
                      />
                    </label>
                    {draft.logoFileId && (
                      <button
                        type="button"
                        onClick={() => saveSettings({ logoFileId: null }, t.admin.customLogoLabel)}
                        className="flex h-9 w-9 items-center justify-center rounded p-1.5 text-vibe-dim hover:text-red-600"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                  <div className="text-xs font-semibold text-vibe-sub">{t.admin.customFaviconLabel}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {draft.faviconFileId && (
                      <img
                        src={`/api/files/${draft.faviconFileId}`}
                        alt={t.admin.customFaviconLabel}
                        className="h-8 w-8 rounded border border-vibe-border bg-white object-contain p-0.5"
                      />
                    )}
                    <label className="vibe-btn-secondary vibe-btn-sm cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingAsset === "favicon" ? t.admin.uploading : draft.faviconFileId ? t.admin.replaceIcon : t.admin.uploadIcon}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.svg"
                        className="hidden"
                        disabled={uploadingAsset != null}
                        onChange={(e) => uploadBrandImage("favicon", e.target.files?.[0])}
                      />
                    </label>
                    {draft.faviconFileId && (
                      <button
                        type="button"
                        onClick={() => saveSettings({ faviconFileId: null }, t.admin.customFaviconLabel)}
                        className="flex h-9 w-9 items-center justify-center rounded p-1.5 text-vibe-dim hover:text-red-600"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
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
                    className="inline-flex items-center gap-2 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1.5 text-xs font-semibold hover:border-vibe-border-strong"
                  >
                    <span className="flex -space-x-1">
                      <span className="h-3.5 w-3.5 rounded-full border border-white" style={{ backgroundColor: p.primary }} />
                      <span className="h-3.5 w-3.5 rounded-full border border-white" style={{ backgroundColor: p.secondary }} />
                      <span className="h-3.5 w-3.5 rounded-full border border-white" style={{ backgroundColor: p.accent }} />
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
                  <div key={c.key}>
                    <label className="mb-1.5 block text-xs font-semibold text-vibe-sub">
                      {c.label}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label={c.label}
                        value={draft[c.key]}
                        onChange={(e) => updateField(c.key, e.target.value.toUpperCase())}
                        className="h-10 w-12 cursor-pointer rounded-lg border border-vibe-border bg-transparent p-0.5"
                      />
                      <input
                        type="text"
                        value={draft[c.key]}
                        onChange={(e) => updateField(c.key, e.target.value)}
                        className="min-h-[40px] w-full rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-2 font-mono text-xs font-bold uppercase text-vibe-ink focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none"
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
              <Button onClick={resetDefaults} isLoading={saving}>
                <RotateCcw className="mr-1.5 h-4 w-4" /> {t.admin.resetAllDefaults}
              </Button>
              <Button variation="primary" isLoading={saving} onClick={() => saveSettings(undefined, t.admin.tabStyling)}>
                <Save className="mr-1.5 h-4 w-4" /> {t.admin.saveStylingLive}
              </Button>
            </Flex>
          </div>

          {/* Live Preview Card */}
          <div className="lg:col-span-2">
            <Card variation="outlined" padding="1.25rem" className="sticky top-20">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-sub">
                  {t.admin.liveThemePreview}
                </span>
                <span className="font-mono text-[10px] text-vibe-dim">
                  {draft.fontScale} · {draft.borderRadius}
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

                <div className="space-y-4 p-4">
                  <div className="flex items-center gap-2.5">
                    {draft.logoFileId ? (
                      <img
                        src={`/api/files/${draft.logoFileId}`}
                        alt={draft.brandName}
                        className="h-9 w-9 shrink-0 border border-vibe-border bg-white object-contain p-0.5 shadow-xs"
                        style={{ borderRadius: previewRadius }}
                      />
                    ) : (
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center text-white shadow-xs"
                        style={{
                          backgroundColor: draft.primaryColor,
                          borderRadius: previewRadius,
                        }}
                      >
                        <GraduationCap className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-extrabold text-vibe-ink">
                        {draft.brandName || "VibeLMS"}
                      </div>
                      <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-vibe-dim">
                        {draft.brandTagline || DEFAULT_SITE_SETTINGS.brandTagline}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div
                      className="flex items-center gap-2 px-3 py-2 text-xs font-bold"
                      style={{
                        backgroundColor: `${draft.primaryColor}1F`,
                        color: `color-mix(in srgb, ${draft.primaryColor} 72%, var(--vibe-ink))`,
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
                      <button
                        type="button"
                        className="w-full px-3 py-1.5 text-xs font-bold text-white"
                        style={{
                          backgroundColor: draft.primaryColor,
                          borderRadius: previewRadius,
                        }}
                      >
                        {t.admin.primaryBtn}
                      </button>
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
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> {t.admin.restoreDefaultLabels}
              </Button>
              <Button variation="primary" isLoading={saving} onClick={() => saveSettings(undefined, t.admin.tabSections)}>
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
                            color: `color-mix(in srgb, ${draft.primaryColor} 72%, var(--vibe-ink))`,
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
      {tab === "controls" && (
        <div className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <Card variation="outlined" padding="1.5rem">
              <Heading level={5} className="mb-4 font-bold">
                {t.admin.accessTogglesTitle}
              </Heading>
              <Flex direction="column" gap="1rem">
                <SwitchField
                  label={t.admin.allowSelfReg}
                  labelPosition="end"
                  isChecked={draft.allowSelfRegistration}
                  onChange={(e) => updateField("allowSelfRegistration", e.target.checked)}
                />
                <SwitchField
                  label={t.admin.enableJoinNewClasses}
                  labelPosition="end"
                  isChecked={draft.defaultJoinEnabled}
                  onChange={(e) => updateField("defaultJoinEnabled", e.target.checked)}
                />
                <SwitchField
                  label={t.admin.enableVocabToggle}
                  labelPosition="end"
                  isChecked={draft.enableVocabSection}
                  onChange={(e) => updateField("enableVocabSection", e.target.checked)}
                />
                <SwitchField
                  label={t.admin.enablePracticeToggle}
                  labelPosition="end"
                  isChecked={draft.enableIeltsPracticeMode}
                  onChange={(e) => updateField("enableIeltsPracticeMode", e.target.checked)}
                />
                <SwitchField
                  label={t.admin.enableNotesToggle}
                  labelPosition="end"
                  isChecked={draft.enableExamNotes}
                  onChange={(e) => updateField("enableExamNotes", e.target.checked)}
                />
                <SwitchField
                  label={t.admin.enableTranscriptionToggle}
                  labelPosition="end"
                  isChecked={draft.enableAudioTranscription}
                  onChange={(e) => updateField("enableAudioTranscription", e.target.checked)}
                />
              </Flex>
            </Card>

            <Card variation="outlined" padding="1.5rem">
              <Heading level={5} className="mb-4 font-bold">
                {t.admin.defaultsLimitsTitle}
              </Heading>
              <Flex direction="column" gap="1rem">
                <TextField
                  label={t.admin.defaultNewCardsLabel}
                  type="number"
                  min={1}
                  max={200}
                  value={String(draft.defaultNewCardsPerDay)}
                  onChange={(e) =>
                    updateField("defaultNewCardsPerDay", Math.max(1, Math.min(200, Number(e.target.value) || 15)))
                  }
                />
                <TextField
                  label={t.admin.maxUploadInputLabel}
                  type="number"
                  min={1}
                  max={200}
                  descriptiveText={t.admin.maxUploadInputHint}
                  value={String(draft.maxUploadSizeMb)}
                  onChange={(e) =>
                    updateField("maxUploadSizeMb", Math.max(1, Math.min(200, Number(e.target.value) || 30)))
                  }
                />
                <SelectField
                  label={t.admin.defaultVoiceInputLabel}
                  value={draft.defaultVoiceAccent}
                  onChange={(e) => updateField("defaultVoiceAccent", e.target.value as DefaultVoiceAccent)}
                >
                  <option value="gb">{t.admin.ukEnglish}</option>
                  <option value="us">{t.admin.usEnglish}</option>
                </SelectField>
              </Flex>
            </Card>
          </div>

          {initialDriveStatus && (
            <GoogleDriveSettingsCard
              initialDrive={initialDriveStatus}
              callbackUrl={driveCallbackUrl}
              initialNotice={initialDriveNotice}
            />
          )}

          <Card variation="outlined" padding="1.5rem">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[var(--vibe-secondary,#0E7490)]" />
                <Heading level={5} className="font-bold">
                  {t.admin.emailSectionTitle}
                </Heading>
              </div>
              <Badge size="small" variation={smtpStatus.configured ? "success" : "warning"}>
                {smtpStatus.configured ? t.admin.smtpConfiguredBadge : t.admin.smtpNotConfiguredBadge}
              </Badge>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="min-w-0 space-y-3">
                <SelectField
                  label={t.admin.emailVerificationModeLabel}
                  descriptiveText={t.admin.emailVerificationModeHint}
                  value={draft.emailVerificationMode}
                  onChange={(e) =>
                    updateField("emailVerificationMode", e.target.value as EmailVerificationMode)
                  }
                >
                  <option value="off">{t.admin.emailVerifyOff}</option>
                  <option value="soft">{t.admin.emailVerifySoft}</option>
                  <option value="strict">{t.admin.emailVerifyStrict}</option>
                </SelectField>
                {smtpStatus.configured ? (
                  <p className="text-xs text-vibe-sub">
                    {t.admin.smtpSenderInfo
                      .replace("{from}", smtpStatus.from ?? "")
                      .replace("{host}", `${smtpStatus.host ?? ""}:${smtpStatus.port ?? ""}`)}
                  </p>
                ) : (
                  <p className="text-xs text-vibe-sub">{t.admin.smtpNotConfiguredHint}</p>
                )}
              </div>
              <div className="flex flex-col justify-end gap-2">
                <TextField
                  label={t.admin.testEmailRecipientLabel}
                  type="email"
                  placeholder="admin@example.com"
                  value={testEmailTo}
                  onChange={(e) => setTestEmailTo(e.target.value)}
                />
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="small"
                    isLoading={sendingTestEmail}
                    isDisabled={!smtpStatus.configured}
                    onClick={sendTestEmail}
                  >
                    <Send className="mr-1.5 h-3.5 w-3.5" />
                    {t.admin.sendTestEmailBtn}
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          <EmailTemplatesEditor
            initialTemplatesJson={draft.emailTemplatesJson}
            brandName={draft.brandName}
            primaryColor={draft.primaryColor}
            saving={saving}
            onSave={async (json) => {
              updateField("emailTemplatesJson", json);
              await saveSettings({ emailTemplatesJson: json }, t.admin.emailTemplatesTitle);
            }}
          />

          <Card variation="outlined" padding="1.5rem">
            <TextAreaField
              label={t.admin.maintenanceNoticeLabel}
              rows={2}
              maxLength={400}
              placeholder={t.admin.maintenancePlaceholder}
              value={draft.maintenanceMessage}
              onChange={(e) => updateField("maintenanceMessage", e.target.value)}
            />
            <Flex justifyContent="space-between" marginTop="1rem" wrap="wrap" gap="0.75rem">
              <Button onClick={resetDefaults} isLoading={saving}>
                <RotateCcw className="mr-1.5 h-4 w-4" /> {t.admin.resetAllDefaults}
              </Button>
              <Button variation="primary" isLoading={saving} onClick={() => saveSettings(undefined, t.admin.tabControls)}>
                <Save className="mr-1.5 h-4 w-4" /> {t.admin.saveControls}
              </Button>
            </Flex>
          </Card>
        </div>
      )}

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

          <Card variation="outlined" padding="0">
            {/* Mobile classroom cards */}
            <div className="divide-y divide-vibe-border md:hidden">
              {classrooms.map((c) => (
                <div key={c.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-vibe-ink">
                        <span className="truncate">{c.title}</span>
                        {c.isIeltsClass && (
                          <Badge size="small" variation="info">
                            IELTS
                          </Badge>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-vibe-dim">{c.levelLabel}</div>
                    </div>
                    <span className="shrink-0 rounded bg-vibe-muted px-2 py-0.5 font-mono text-xs font-bold text-vibe-ink">
                      {c.joinCode}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge size="small" variation={c.isArchived ? "error" : "success"}>
                      {c.isArchived ? t.admin.archived : t.admin.active}
                    </Badge>
                    <Badge size="small" variation={c.joinEnabled ? "info" : "warning"}>
                      {c.joinEnabled ? t.admin.joinOpen : t.admin.joinLocked}
                    </Badge>
                    <span className="text-xs font-mono text-vibe-sub">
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
                      className="min-h-[36px] w-full rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-xs font-semibold text-vibe-ink focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none disabled:opacity-60"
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
                      onClick={() => patchClassroom(c.id, { joinEnabled: !c.joinEnabled })}
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 text-xs font-semibold text-vibe-ink"
                    >
                      {c.joinEnabled ? t.admin.lockJoin : t.admin.openJoin}
                    </button>
                    <button
                      type="button"
                      onClick={() => patchClassroom(c.id, { isArchived: !c.isArchived })}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 text-xs font-semibold text-vibe-ink"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      {c.isArchived ? t.admin.unarchive : t.admin.archive}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteClassroomTarget(c)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 text-xs font-semibold text-red-600 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> {t.common.delete}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
            <Table highlightOnHover className="min-w-[680px]">
              <TableHead>
                <TableRow>
                  <TableCell as="th" className="whitespace-nowrap">{t.admin.colClassroom}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap">{t.admin.colTeacher}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap">{t.admin.colStudents}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap">{t.admin.colJoinCode}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap">{t.admin.colStatus}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap">{t.admin.colActions}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {classrooms.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                        <span>{c.title}</span>
                        {c.isIeltsClass && (
                          <Badge size="small" variation="info">
                            IELTS
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-vibe-dim">{c.levelLabel}</div>
                    </TableCell>
                    <TableCell>
                      <select
                        aria-label={`${t.admin.colTeacher} — ${c.title}`}
                        disabled={classroomBusyId === c.id}
                        value={c.teacherId}
                        onChange={(e) => {
                          if (e.target.value && e.target.value !== c.teacherId) {
                            patchClassroom(c.id, { teacherId: e.target.value });
                          }
                        }}
                        className="min-h-[36px] max-w-[200px] rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-xs font-semibold text-vibe-ink focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none disabled:opacity-60 sm:min-h-0"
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
                    <TableCell className="font-mono text-xs">{c.studentCount}</TableCell>
                    <TableCell>
                      <span className="rounded bg-vibe-muted px-2 py-0.5 font-mono text-xs font-bold">
                        {c.joinCode}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge size="small" variation={c.isArchived ? "error" : "success"}>
                          {c.isArchived ? t.admin.archived : t.admin.active}
                        </Badge>
                        <Badge size="small" variation={c.joinEnabled ? "info" : "warning"}>
                          {c.joinEnabled ? t.admin.joinOpen : t.admin.joinLocked}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="small"
                          variation="link"
                          onClick={() => patchClassroom(c.id, { joinEnabled: !c.joinEnabled })}
                        >
                          {c.joinEnabled ? t.admin.lockJoin : t.admin.openJoin}
                        </Button>
                        <Button
                          size="small"
                          variation="link"
                          onClick={() => patchClassroom(c.id, { isArchived: !c.isArchived })}
                        >
                          <Archive className="mr-1 h-3.5 w-3.5" />
                          {c.isArchived ? t.admin.unarchive : t.admin.archive}
                        </Button>
                        <button
                          type="button"
                          onClick={() => setDeleteClassroomTarget(c)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2 text-xs font-semibold text-red-600 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-400"
                          title={t.common.delete}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> {t.common.delete}
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          </Card>

          <ConfirmDialog
            open={Boolean(deleteClassroomTarget)}
            onClose={() => setDeleteClassroomTarget(null)}
            onConfirm={confirmDeleteClassroom}
            title={t.classrooms.deleteClassroomConfirmTitle}
            subtitle={deleteClassroomTarget?.title ?? ""}
            body={t.classrooms.deleteClassroomConfirmBody}
            confirmLabel={t.classrooms.deleteClassroom}
            busy={deletingClassroom}
          />
        </div>
      )}
      {/* TAB 7: TUITION SLIPS (ADMIN-ONLY) */}
      {tab === "tuition" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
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
              <a
                href="/api/admin/tuition-tool"
                target="_blank"
                rel="noopener noreferrer"
                className="vibe-btn-secondary vibe-btn-sm"
              >
                <ExternalLink className="h-3.5 w-3.5" /> {t.admin.openNewTab}
              </a>
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl border border-vibe-border bg-white shadow-sm">
            <iframe
              src="/api/admin/tuition-tool"
              title={t.admin.tuitionTitle}
              className="block h-[82dvh] min-h-[760px] w-full border-0"
            />
          </div>
        </div>
      )}
      {/* TAB 8: AUDIT LOG */}
      {tab === "audit" && (
        <Card variation="outlined" padding="0">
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
                      {a.action}
                    </Badge>
                    <span className="font-mono text-[11px] text-vibe-dim">
                      {new Date(a.createdAt).toLocaleString(
                        locale === "vi" ? "vi-VN" : "en-US",
                        mounted ? undefined : { timeZone: "UTC" },
                      )}
                    </span>
                  </div>
                  <div className="break-all text-xs font-semibold text-vibe-ink">{a.actorEmail}</div>
                  <div className="break-all font-mono text-[11px] text-vibe-sub">{a.target}</div>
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
                    <TableCell className="whitespace-nowrap font-mono text-xs text-vibe-sub">
                      {new Date(a.createdAt).toLocaleString(
                        locale === "vi" ? "vi-VN" : "en-US",
                        mounted ? undefined : { timeZone: "UTC" },
                      )}
                    </TableCell>
                    <TableCell className="text-xs font-semibold">{a.actorEmail}</TableCell>
                    <TableCell>
                      <Badge size="small" variation="info">
                        {a.action}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{a.target}</TableCell>
                    <TableCell className="text-xs text-vibe-sub">{a.details || "—"}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          </div>
        </Card>
      )}
    </div>
  );
}
