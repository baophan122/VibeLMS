"use client";

import { useState } from "react";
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
  Download,
  FolderOpen,
  GraduationCap,
  HardDrive,
  History,
  Layers,
  LayoutDashboard,
  Megaphone,
  Palette,
  RotateCcw,
  Save,
  Settings,
  Shield,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Type,
  Upload,
  Users,
  ClipboardCheck,
} from "lucide-react";
import { StatCard } from "@/components/ui";
import { AdminUsersClient } from "@/components/admin/AdminUsersClient";
import {
  DEFAULT_SITE_SETTINGS,
  RADIUS_PRESET_MAP,
  type AnnouncementTone,
  type BorderRadiusPreset,
  type DefaultColorMode,
  type DefaultVoiceAccent,
  type FontScalePreset,
  type SiteSettings,
} from "@/lib/settings/schema";

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: string;
}

export interface AdminClassroomRow {
  id: string;
  title: string;
  levelLabel: string;
  teacherName: string;
  joinCode: string;
  joinEnabled: boolean;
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

type AdminTab = "overview" | "styling" | "sections" | "controls" | "users" | "classrooms" | "audit";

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
    | "navClassroomsLabel"
    | "navExercisesLabel"
    | "navGradingLabel"
    | "navIeltsLabel"
    | "navVocabLabel"
    | "navMaterialsLabel"
    | "navProgressLabel"
    | "navAdminLabel";
  route: string;
  defaultLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { key: "navDashboardLabel", route: "/dashboard", defaultLabel: "Dashboard", icon: LayoutDashboard },
  { key: "navClassroomsLabel", route: "/classrooms", defaultLabel: "Classrooms", icon: Users },
  { key: "navExercisesLabel", route: "/exercises", defaultLabel: "Exercises", icon: BookOpen },
  { key: "navGradingLabel", route: "/grading", defaultLabel: "Grading Queue", icon: ClipboardCheck },
  { key: "navIeltsLabel", route: "/ielts", defaultLabel: "IELTS Practice", icon: Award },
  { key: "navVocabLabel", route: "/vocab", defaultLabel: "Vocabulary", icon: Layers },
  { key: "navMaterialsLabel", route: "/materials", defaultLabel: "Materials", icon: FolderOpen },
  { key: "navProgressLabel", route: "/progress", defaultLabel: "My Progress", icon: TrendingUp },
  { key: "navAdminLabel", route: "/admin", defaultLabel: "Admin Console", icon: Shield },
];

export function AdminConsoleClient({
  initialSettings,
  initialUsers,
  initialClassrooms,
  stats,
  bandTables,
  auditLogs = [],
}: {
  initialSettings: SiteSettings;
  initialUsers: AdminUserRow[];
  initialClassrooms: AdminClassroomRow[];
  stats: {
    usersCount: number;
    classroomsCount: number;
    testsCount: number;
    vocabDecksCount: number;
    storageLabel: string;
    fileCount: number;
  };
  bandTables: Array<{ title: string; rows: BandRow[] }>;
  auditLogs?: AuditLogRow[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [draft, setDraft] = useState<SiteSettings>(initialSettings);
  const [classrooms, setClassrooms] = useState<AdminClassroomRow[]>(initialClassrooms);
  const [saving, setSaving] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<"logo" | "favicon" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function uploadBrandImage(kind: "logo" | "favicon", file: File | undefined) {
    if (!file) return;
    setUploadingAsset(kind);
    setError(null);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", "IMAGE");
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `Failed to upload ${kind}`);
        return;
      }
      const field = kind === "logo" ? "logoFileId" : "faviconFileId";
      updateField(field, data.file.id);
      await saveSettings({ [field]: data.file.id }, kind === "logo" ? "Logo" : "Favicon");
    } catch {
      setError(`Network error while uploading ${kind}`);
    } finally {
      setUploadingAsset(null);
    }
  }

  function updateField<K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setMessage(null);
    setError(null);
  }

  async function saveSettings(subset?: Partial<SiteSettings>, label = "Settings") {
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
        navClassroomsLabel: draft.navClassroomsLabel,
        navExercisesLabel: draft.navExercisesLabel,
        navGradingLabel: draft.navGradingLabel,
        navIeltsLabel: draft.navIeltsLabel,
        navVocabLabel: draft.navVocabLabel,
        navMaterialsLabel: draft.navMaterialsLabel,
        navProgressLabel: draft.navProgressLabel,
        navAdminLabel: draft.navAdminLabel,
        allowSelfRegistration: draft.allowSelfRegistration,
        defaultJoinEnabled: draft.defaultJoinEnabled,
        defaultNewCardsPerDay: Number(draft.defaultNewCardsPerDay),
        defaultVoiceAccent: draft.defaultVoiceAccent,
        enableVocabSection: draft.enableVocabSection,
        enableIeltsPracticeMode: draft.enableIeltsPracticeMode,
        enableExamNotes: draft.enableExamNotes,
        maxUploadSizeMb: Number(draft.maxUploadSizeMb),
        maintenanceMessage: draft.maintenanceMessage,
      };
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to save settings");
        return;
      }
      setDraft(data.settings);
      setMessage(`${label} saved and applied live.`);
      router.refresh();
    } catch {
      setError("Network error while saving settings.");
    } finally {
      setSaving(false);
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
        setError(data.error ?? "Unable to reset defaults");
        return;
      }
      setDraft(data.settings);
      setMessage("All styling, section labels, and LMS policies reset to defaults.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function patchClassroom(
    classroomId: string,
    patch: { joinEnabled?: boolean; isArchived?: boolean },
  ) {
    const res = await fetch(`/api/admin/classrooms/${classroomId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      setClassrooms((prev) =>
        prev.map((c) =>
          c.id === classroomId
            ? {
                ...c,
                joinEnabled: data.classroom.joinEnabled,
                isArchived: data.classroom.isArchived,
              }
            : c,
        ),
      );
      router.refresh();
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
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-vibe-border bg-vibe-surface p-1.5">
        {(
          [
            { key: "overview", label: "Overview", icon: LayoutDashboard },
            { key: "styling", label: "Styling & Branding", icon: Palette },
            { key: "sections", label: "Section Names", icon: Type },
            { key: "controls", label: "LMS Controls", icon: SlidersHorizontal },
            { key: "users", label: "Users", icon: Users },
            { key: "classrooms", label: "Classrooms", icon: BookOpen },
            { key: "audit", label: "Audit Log", icon: History },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setTab(t.key);
              setMessage(null);
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold ${
              tab === t.key
                ? "vibe-brand-bg shadow-xs"
                : "text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink"
            }`}
          >
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Total Users" value={stats.usersCount} icon={<Users className="h-5 w-5" />} />
            <StatCard
              label="Classrooms"
              value={stats.classroomsCount}
              icon={<BookOpen className="h-5 w-5" />}
              accentColor={draft.secondaryColor}
            />
            <StatCard
              label="IELTS Tests"
              value={stats.testsCount}
              icon={<Award className="h-5 w-5" />}
              accentColor={draft.accentColor}
            />
            <StatCard
              label="Vocab Decks"
              value={stats.vocabDecksCount}
              icon={<Layers className="h-5 w-5" />}
              accentColor="#059669"
            />
            <StatCard
              label="Local Disk Uploads"
              value={stats.storageLabel}
              hint={`${stats.fileCount} stored files`}
              icon={<HardDrive className="h-5 w-5" />}
              accentColor="#D97706"
            />
          </div>

          <Card variation="outlined" padding="1.25rem">
            <Flex justifyContent="space-between" alignItems="center" wrap="wrap" gap="0.75rem">
              <div>
                <Heading level={5} className="font-bold">
                  Active Platform Configuration
                </Heading>
                <Text fontSize="0.8rem" variation="secondary">
                  Current brand identity and policy switches across {draft.brandName}.
                </Text>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href="/api/admin/backup"
                  className="vibe-btn-secondary min-h-[2.125rem] px-3 py-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" /> Backup DB
                </a>
                <Button size="small" onClick={() => setTab("styling")}>
                  <Palette className="mr-1.5 h-3.5 w-3.5" /> Customize UI
                </Button>
                <Button size="small" variation="primary" onClick={() => setTab("controls")}>
                  <Settings className="mr-1.5 h-3.5 w-3.5" /> Manage Policies
                </Button>
              </div>
            </Flex>
            <Divider marginBlock="1rem" />
            <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="font-bold text-vibe-sub">Self-Registration</div>
                <div className="mt-1">
                  <Badge size="small" variation={draft.allowSelfRegistration ? "success" : "error"}>
                    {draft.allowSelfRegistration ? "Enabled" : "Disabled"}
                  </Badge>
                </div>
              </div>
              <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="font-bold text-vibe-sub">{draft.navVocabLabel}</div>
                <div className="mt-1">
                  <Badge size="small" variation={draft.enableVocabSection ? "success" : "error"}>
                    {draft.enableVocabSection ? "Visible" : "Hidden"}
                  </Badge>
                </div>
              </div>
              <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="font-bold text-vibe-sub">Default Voice</div>
                <div className="mt-1 font-mono font-bold text-vibe-ink">
                  {draft.defaultVoiceAccent === "us" ? "American (US)" : "British (UK)"}
                </div>
              </div>
              <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="font-bold text-vibe-sub">Max Upload Limit</div>
                <div className="mt-1 font-mono font-bold text-vibe-ink">
                  {draft.maxUploadSizeMb} MB
                </div>
              </div>
            </div>
          </Card>

          <Card variation="outlined" padding="1.25rem">
            <Heading level={5} className="mb-3 font-bold">
              IELTS Band Score Conversion Table
            </Heading>
            <div className="grid gap-4 md:grid-cols-3">
              {bandTables.map((t) => (
                <div key={t.title} className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                    {t.title}
                  </div>
                  <div className="space-y-1 font-mono text-xs">
                    {t.rows.map((r) => (
                      <div key={r.band} className="flex justify-between">
                        <span>{r.min === r.max ? r.min : `${r.min}–${r.max}`} / 40</span>
                        <strong style={{ color: draft.primaryColor }}>{r.band.toFixed(1)}</strong>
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
                Brand Identity &amp; Global Banner
              </Heading>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Brand Name"
                  maxLength={40}
                  value={draft.brandName}
                  onChange={(e) => updateField("brandName", e.target.value)}
                />
                <TextField
                  label="Brand Tagline"
                  maxLength={60}
                  value={draft.brandTagline}
                  onChange={(e) => updateField("brandTagline", e.target.value)}
                />
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                  <div className="text-xs font-semibold text-vibe-sub">Custom Logo (PNG / SVG / WebP)</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {draft.logoFileId && (
                      <img
                        src={`/api/files/${draft.logoFileId}`}
                        alt="Current logo"
                        className="h-9 w-9 rounded-lg border border-vibe-border bg-white object-contain p-0.5"
                      />
                    )}
                    <label className="vibe-btn-secondary min-h-[2.125rem] cursor-pointer px-3 py-1 text-xs">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingAsset === "logo" ? "Uploading..." : draft.logoFileId ? "Replace Logo" : "Upload Logo"}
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
                        onClick={() => saveSettings({ logoFileId: null }, "Logo cleared")}
                        className="rounded p-1.5 text-vibe-dim hover:text-red-600"
                        aria-label="Remove custom logo"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                  <div className="text-xs font-semibold text-vibe-sub">Custom Favicon (PNG / SVG / WebP)</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {draft.faviconFileId && (
                      <img
                        src={`/api/files/${draft.faviconFileId}`}
                        alt="Current favicon"
                        className="h-8 w-8 rounded border border-vibe-border bg-white object-contain p-0.5"
                      />
                    )}
                    <label className="vibe-btn-secondary min-h-[2.125rem] cursor-pointer px-3 py-1 text-xs">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingAsset === "favicon" ? "Uploading..." : draft.faviconFileId ? "Replace Icon" : "Upload Icon"}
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
                        onClick={() => saveSettings({ faviconFileId: null }, "Favicon cleared")}
                        className="rounded p-1.5 text-vibe-dim hover:text-red-600"
                        aria-label="Remove custom favicon"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-4">
                <div className="sm:col-span-3">
                  <TextField
                    label="Global Announcement Banner"
                    placeholder="Optional notice displayed at the top of every page..."
                    maxLength={300}
                    value={draft.announcementBanner}
                    onChange={(e) => updateField("announcementBanner", e.target.value)}
                  />
                </div>
                <SelectField
                  label="Tone"
                  value={draft.announcementTone}
                  onChange={(e) => updateField("announcementTone", e.target.value as AnnouncementTone)}
                >
                  <option value="info">Info</option>
                  <option value="warning">Warning</option>
                  <option value="success">Success</option>
                </SelectField>
              </div>
            </Card>

            <Card variation="outlined" padding="1.5rem">
              <Heading level={5} className="mb-3 font-bold">
                Color Palette &amp; Presets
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
                    { key: "primaryColor", label: "Primary Color" },
                    { key: "secondaryColor", label: "Secondary Color" },
                    { key: "accentColor", label: "Accent Color" },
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
                        className="w-full rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-2 font-mono text-xs font-bold uppercase focus:border-[#1D4E89] focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="min-w-0">
                  <SelectField
                    label="Border Radius"
                    value={draft.borderRadius}
                    onChange={(e) => updateField("borderRadius", e.target.value as BorderRadiusPreset)}
                  >
                    <option value="sharp">Sharp (4px)</option>
                    <option value="rounded">Rounded (14px)</option>
                    <option value="pill">Pill (20px)</option>
                  </SelectField>
                </div>
                <div className="min-w-0">
                  <SelectField
                    label="Font Scale"
                    value={draft.fontScale}
                    onChange={(e) => updateField("fontScale", e.target.value as FontScalePreset)}
                  >
                    <option value="compact">Compact (15px)</option>
                    <option value="default">Default (16px)</option>
                    <option value="comfortable">Large (17px)</option>
                  </SelectField>
                </div>
                <div className="min-w-0">
                  <SelectField
                    label="Color Mode"
                    value={draft.defaultColorMode}
                    onChange={(e) => updateField("defaultColorMode", e.target.value as DefaultColorMode)}
                  >
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                    <option value="system">System</option>
                  </SelectField>
                </div>
              </div>
            </Card>

            <Flex justifyContent="space-between" wrap="wrap" gap="0.75rem">
              <Button size="small" onClick={resetDefaults} isLoading={saving}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset All to Defaults
              </Button>
              <Button variation="primary" isLoading={saving} onClick={() => saveSettings(undefined, "Styling & Branding")}>
                <Save className="mr-1.5 h-4 w-4" /> Save Styling &amp; Apply Live
              </Button>
            </Flex>
          </div>

          {/* Live Preview Card */}
          <div className="lg:col-span-2">
            <Card variation="outlined" padding="1.25rem" className="sticky top-20">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-sub">
                  Live Theme Preview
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
                        {draft.brandTagline || "English & IELTS"}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div
                      className="flex items-center gap-2 px-3 py-2 text-xs font-bold"
                      style={{
                        backgroundColor: `${draft.primaryColor}1F`,
                        color: draft.primaryColor,
                        borderRadius: previewRadius,
                      }}
                    >
                      <LayoutDashboard className="h-3.5 w-3.5" />
                      {draft.navDashboardLabel}
                    </div>
                    <div className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-vibe-sub">
                      <Award className="h-3.5 w-3.5" />
                      {draft.navIeltsLabel}
                    </div>
                    <div className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-vibe-sub">
                      <Layers className="h-3.5 w-3.5" />
                      {draft.navVocabLabel}
                    </div>
                  </div>

                  <div
                    className="border border-vibe-border bg-vibe-surface p-3"
                    style={{ borderRadius: previewRadius }}
                  >
                    <div className="text-xs font-bold text-vibe-ink">Sample Assignment Card</div>
                    <p className="mt-1 text-[11px] text-vibe-sub">
                      Previewing radius, accent tags, and primary action button contrast.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <span
                        className="rounded px-2 py-0.5 text-[10px] font-bold text-white"
                        style={{ backgroundColor: draft.secondaryColor }}
                      >
                        Secondary
                      </span>
                      <span
                        className="rounded px-2 py-0.5 text-[10px] font-bold text-white"
                        style={{ backgroundColor: draft.accentColor }}
                      >
                        Accent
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
                        Primary Button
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
              Sidebar Section Names
            </Heading>
            <Text fontSize="0.8rem" variation="secondary" className="mb-4 block">
              Rename any navigation item across the entire LMS (for example, &ldquo;Vocabulary&rdquo; → &ldquo;Word Bank&rdquo; or &ldquo;Classrooms&rdquo; → &ldquo;Cohorts&rdquo;).
            </Text>
            <div className="grid gap-4 sm:grid-cols-2">
              {NAV_FIELDS.map((f) => (
                <div key={f.key}>
                  <TextField
                    label={`${f.defaultLabel} (${f.route})`}
                    maxLength={32}
                    value={draft[f.key]}
                    onChange={(e) => updateField(f.key, e.target.value)}
                  />
                </div>
              ))}
            </div>
            <Flex justifyContent="space-between" marginTop="1.5rem" wrap="wrap" gap="0.75rem">
              <Button
                size="small"
                onClick={() => {
                  setDraft((prev) => ({
                    ...prev,
                    navDashboardLabel: DEFAULT_SITE_SETTINGS.navDashboardLabel,
                    navClassroomsLabel: DEFAULT_SITE_SETTINGS.navClassroomsLabel,
                    navExercisesLabel: DEFAULT_SITE_SETTINGS.navExercisesLabel,
                    navGradingLabel: DEFAULT_SITE_SETTINGS.navGradingLabel,
                    navIeltsLabel: DEFAULT_SITE_SETTINGS.navIeltsLabel,
                    navVocabLabel: DEFAULT_SITE_SETTINGS.navVocabLabel,
                    navMaterialsLabel: DEFAULT_SITE_SETTINGS.navMaterialsLabel,
                    navProgressLabel: DEFAULT_SITE_SETTINGS.navProgressLabel,
                    navAdminLabel: DEFAULT_SITE_SETTINGS.navAdminLabel,
                  }));
                }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Restore Default Labels
              </Button>
              <Button variation="primary" isLoading={saving} onClick={() => saveSettings(undefined, "Section Names")}>
                <Save className="mr-1.5 h-4 w-4" /> Save Section Names
              </Button>
            </Flex>
          </Card>

          <Card variation="outlined" padding="1.25rem">
            <div className="mb-3 text-[11px] font-bold uppercase tracking-wider text-vibe-sub">
              Sidebar Preview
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
                        ? { backgroundColor: `${draft.primaryColor}1F`, color: draft.primaryColor }
                        : undefined
                    }
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{draft[f.key] || f.defaultLabel}</span>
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
                Access &amp; Feature Toggles
              </Heading>
              <Flex direction="column" gap="1rem">
                <SwitchField
                  label="Allow student self-registration"
                  labelPosition="end"
                  isChecked={draft.allowSelfRegistration}
                  onChange={(e) => updateField("allowSelfRegistration", e.target.checked)}
                />
                <SwitchField
                  label="Enable join codes on newly created classrooms"
                  labelPosition="end"
                  isChecked={draft.defaultJoinEnabled}
                  onChange={(e) => updateField("defaultJoinEnabled", e.target.checked)}
                />
                <SwitchField
                  label="Enable Vocabulary Studio section"
                  labelPosition="end"
                  isChecked={draft.enableVocabSection}
                  onChange={(e) => updateField("enableVocabSection", e.target.checked)}
                />
                <SwitchField
                  label="Enable IELTS Practice Mode (untimed)"
                  labelPosition="end"
                  isChecked={draft.enableIeltsPracticeMode}
                  onChange={(e) => updateField("enableIeltsPracticeMode", e.target.checked)}
                />
                <SwitchField
                  label="Enable Exam Notes & Bookmarks drawer"
                  labelPosition="end"
                  isChecked={draft.enableExamNotes}
                  onChange={(e) => updateField("enableExamNotes", e.target.checked)}
                />
              </Flex>
            </Card>

            <Card variation="outlined" padding="1.5rem">
              <Heading level={5} className="mb-4 font-bold">
                Defaults &amp; Operational Limits
              </Heading>
              <Flex direction="column" gap="1rem">
                <TextField
                  label="Default New Cards / Day (new decks)"
                  type="number"
                  min={1}
                  max={200}
                  value={String(draft.defaultNewCardsPerDay)}
                  onChange={(e) =>
                    updateField("defaultNewCardsPerDay", Math.max(1, Math.min(200, Number(e.target.value) || 15)))
                  }
                />
                <TextField
                  label="Max File Upload Size (MB)"
                  type="number"
                  min={1}
                  max={200}
                  descriptiveText="Applies to materials (documents, photos, audio, video), speaking recordings, worksheets, and attachments."
                  value={String(draft.maxUploadSizeMb)}
                  onChange={(e) =>
                    updateField("maxUploadSizeMb", Math.max(1, Math.min(200, Number(e.target.value) || 30)))
                  }
                />
                <SelectField
                  label="Default Pronunciation Voice"
                  value={draft.defaultVoiceAccent}
                  onChange={(e) => updateField("defaultVoiceAccent", e.target.value as DefaultVoiceAccent)}
                >
                  <option value="gb">British English (UK)</option>
                  <option value="us">American English (US)</option>
                </SelectField>
              </Flex>
            </Card>
          </div>

          <Card variation="outlined" padding="1.5rem">
            <TextAreaField
              label="Maintenance Notice (shown to Teachers & Students only)"
              rows={2}
              maxLength={400}
              placeholder="e.g. Scheduled backup tonight at 23:00 UTC — please submit essays beforehand."
              value={draft.maintenanceMessage}
              onChange={(e) => updateField("maintenanceMessage", e.target.value)}
            />
            <Flex justifyContent="space-between" marginTop="1rem" wrap="wrap" gap="0.75rem">
              <Button size="small" onClick={resetDefaults} isLoading={saving}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset All Defaults
              </Button>
              <Button variation="primary" isLoading={saving} onClick={() => saveSettings(undefined, "LMS Controls")}>
                <Save className="mr-1.5 h-4 w-4" /> Save LMS Controls
              </Button>
            </Flex>
          </Card>
        </div>
      )}

      {/* TAB 5: USERS */}
      {tab === "users" && <AdminUsersClient initialUsers={initialUsers} />}

      {/* TAB 6: CLASSROOMS */}
      {tab === "classrooms" && (
        <Card variation="outlined" padding="0" className="overflow-x-auto">
          <Table highlightOnHover>
            <TableHead>
              <TableRow>
                <TableCell as="th">Classroom</TableCell>
                <TableCell as="th">Teacher</TableCell>
                <TableCell as="th">Students</TableCell>
                <TableCell as="th">Join Code</TableCell>
                <TableCell as="th">Status</TableCell>
                <TableCell as="th">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {classrooms.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <div className="font-semibold">{c.title}</div>
                    <div className="text-xs text-vibe-dim">{c.levelLabel}</div>
                  </TableCell>
                  <TableCell>{c.teacherName}</TableCell>
                  <TableCell className="font-mono text-xs">{c.studentCount}</TableCell>
                  <TableCell>
                    <span className="rounded bg-vibe-muted px-2 py-0.5 font-mono text-xs font-bold">
                      {c.joinCode}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge size="small" variation={c.isArchived ? "error" : "success"}>
                        {c.isArchived ? "Archived" : "Active"}
                      </Badge>
                      <Badge size="small" variation={c.joinEnabled ? "info" : "warning"}>
                        {c.joinEnabled ? "Join Open" : "Join Locked"}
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
                        {c.joinEnabled ? "Lock Join" : "Open Join"}
                      </Button>
                      <Button
                        size="small"
                        variation="link"
                        onClick={() => patchClassroom(c.id, { isArchived: !c.isArchived })}
                      >
                        <Archive className="mr-1 h-3.5 w-3.5" />
                        {c.isArchived ? "Unarchive" : "Archive"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      {/* TAB 7: AUDIT LOG */}
      {tab === "audit" && (
        <Card variation="outlined" padding="0" className="overflow-x-auto">
          <Table highlightOnHover>
            <TableHead>
              <TableRow>
                <TableCell as="th">Time</TableCell>
                <TableCell as="th">Actor</TableCell>
                <TableCell as="th">Action</TableCell>
                <TableCell as="th">Target</TableCell>
                <TableCell as="th">Details</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {auditLogs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-sm text-vibe-sub">
                    No administrative actions recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                auditLogs.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-vibe-sub">
                      {new Date(a.createdAt).toLocaleString()}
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
        </Card>
      )}
    </div>
  );
}
