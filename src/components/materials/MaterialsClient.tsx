"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MediaPlayerInstance } from "@vidstack/react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Flex,
  SelectField,
  TextAreaField,
  TextField,
} from "@aws-amplify/ui-react";
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Headphones,
  Image as ImageIcon,
  Megaphone,
  Pencil,
  Search,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import { EmptyState, ModalDialog, PageHeader } from "@/components/ui";
import {
  AudienceSelector,
  formatAudienceBadgeLabel,
  type AudienceClassroomOption,
  type AudienceStudentOption,
} from "@/components/ui/AudienceSelector";
import { useLocale } from "@/components/providers/LocaleProvider";
import { VibeMediaPlayer } from "@/components/media/VibeMediaPlayer";
import { SyncedTranscriptPanel } from "@/components/media/SyncedTranscriptPanel";
import { VibeZoomableImage } from "@/components/media/VibeImageLightbox";
import { VibeDocumentViewer } from "@/components/media/VibeDocumentViewer";
import { normalizeAudienceScope, type AudienceScope } from "@/lib/auth/audience-types";
import {
  MATERIAL_ACCEPT_ATTR,
  detectMaterialKind,
  formatFileSize,
  stripFileExtension,
  type MaterialKind,
} from "@/lib/materials/helpers";
import { compressImageFile, compressVideoFile } from "@/lib/media/compress";
import { uploadFileToDriveChunked } from "@/lib/media/client-upload";
import { formatDateShort } from "@/lib/utils";

export interface MaterialItem {
  id: string;
  title: string;
  description: string;
  topicTag: string;
  kind: MaterialKind;
  visibility: string;
  classroomId: string | null;
  classroomTitle: string | null;
  targetStudentId?: string | null;
  targetStudentName?: string | null;
  uploaderId: string;
  uploaderName: string;
  fileAssetId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  hasTranscript?: boolean;
  createdAt: string;
  canDelete: boolean;
}

const KIND_META: Record<
  MaterialKind,
  { icon: typeof FileText; badge: "info" | "success" | "warning" | "error"; accent: string }
> = {
  DOCUMENT: { icon: FileText, badge: "info", accent: "#1D4E89" },
  IMAGE: { icon: ImageIcon, badge: "success", accent: "#059669" },
  AUDIO: { icon: Headphones, badge: "warning", accent: "#D97706" },
  VIDEO: { icon: Video, badge: "error", accent: "#7C3AED" },
};

export interface DriveUploadClientConfig {
  enabled: boolean;
  thresholdMb: number;
  maxUploadSizeMb: number;
  hasVideosFolder: boolean;
  hasDocumentsFolder: boolean;
}

export function MaterialsClient({
  role,
  maxUploadSizeMb,
  transcriptionEnabled = true,
  vocabEnabled = true,
  driveUploadConfig,
  classrooms,
  students = [],
  initialMaterials,
}: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  maxUploadSizeMb: number;
  transcriptionEnabled?: boolean;
  vocabEnabled?: boolean;
  driveUploadConfig?: DriveUploadClientConfig;
  classrooms: AudienceClassroomOption[];
  students?: AudienceStudentOption[];
  initialMaterials: MaterialItem[];
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const canUpload = role === "TEACHER" || role === "ADMIN";
  const localMaxBytes = maxUploadSizeMb * 1024 * 1024;
  const driveThresholdBytes = (driveUploadConfig?.thresholdMb ?? maxUploadSizeMb) * 1024 * 1024;
  const driveMaxBytes = (driveUploadConfig?.maxUploadSizeMb ?? maxUploadSizeMb) * 1024 * 1024;

  function canUseDriveForKind(kind: MaterialKind | null): boolean {
    if (!driveUploadConfig?.enabled || !kind) return false;
    if (kind === "VIDEO") return driveUploadConfig.hasVideosFolder;
    if (kind === "DOCUMENT") return driveUploadConfig.hasDocumentsFolder;
    return false;
  }

  function maxAllowedMbForKind(kind: MaterialKind | null): number {
    if (canUseDriveForKind(kind) && driveUploadConfig) {
      return Math.max(maxUploadSizeMb, driveUploadConfig.maxUploadSizeMb);
    }
    return maxUploadSizeMb;
  }

  const [materials, setMaterials] = useState<MaterialItem[]>(initialMaterials);
  const [kindFilter, setKindFilter] = useState<"ALL" | MaterialKind>("ALL");
  const [classroomFilter, setClassroomFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setMaterials(initialMaterials);
  }, [initialMaterials]);

  const defaultTopic = locale === "vi" ? "Chung" : "General";

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [topicTag, setTopicTag] = useState(defaultTopic);
  const [visibility, setVisibility] = useState<AudienceScope>("ALL");
  const [classroomId, setClassroomId] = useState(classrooms[0]?.id ?? "");
  const [targetStudentId, setTargetStudentId] = useState(students[0]?.id ?? "");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadPhase, setUploadPhase] = useState<"idle" | "compressing" | "uploading">("idle");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [optimizeMedia, setOptimizeMedia] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const activeXhrRef = useRef<XMLHttpRequest | null>(null);

  // Preview & Delete & Edit & Share modal state
  const [previewItem, setPreviewItem] = useState<MaterialItem | null>(null);
  const [previewTimeSec, setPreviewTimeSec] = useState(0);
  const [previewHasTranscript, setPreviewHasTranscript] = useState(false);
  const previewPlayerRef = useRef<MediaPlayerInstance | null>(null);

  useEffect(() => {
    setPreviewTimeSec(0);
    setPreviewHasTranscript(Boolean(previewItem?.hasTranscript));
  }, [previewItem]);
  const [deleteTarget, setDeleteTarget] = useState<MaterialItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editTarget, setEditTarget] = useState<MaterialItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editTopic, setEditTopic] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editVisibility, setEditVisibility] = useState<AudienceScope>("ALL");
  const [editClassroomId, setEditClassroomId] = useState(classrooms[0]?.id ?? "");
  const [editStudentId, setEditStudentId] = useState(students[0]?.id ?? "");
  const [editBusy, setEditBusy] = useState(false);
  const [shareTarget, setShareTarget] = useState<MaterialItem | null>(null);
  const [shareClassroomId, setShareClassroomId] = useState(classrooms[0]?.id ?? "");
  const [shareBusy, setShareBusy] = useState(false);

  const kindLabels: Record<MaterialKind, string> = {
    DOCUMENT: t.materials.typeDocument,
    IMAGE: t.materials.typeImage,
    AUDIO: t.materials.typeAudio,
    VIDEO: t.materials.typeVideo,
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (kindFilter !== "ALL" && m.kind !== kindFilter) return false;
      if (classroomFilter !== "ALL") {
        if (classroomFilter === "SHARED" && m.visibility !== "ALL") return false;
        if (classroomFilter === "GENERAL_STUDENTS" && m.visibility !== "GENERAL_STUDENTS") return false;
        if (classroomFilter === "DIRECT_STUDENT" && m.visibility !== "DIRECT_STUDENT") return false;
        if (classroomFilter === "PRIVATE" && m.visibility !== "PRIVATE") return false;
        if (
          classroomFilter !== "SHARED" &&
          classroomFilter !== "GENERAL_STUDENTS" &&
          classroomFilter !== "DIRECT_STUDENT" &&
          classroomFilter !== "PRIVATE" &&
          m.classroomId !== classroomFilter
        ) {
          return false;
        }
      }
      if (
        q &&
        !m.title.toLowerCase().includes(q) &&
        !m.description.toLowerCase().includes(q) &&
        !m.topicTag.toLowerCase().includes(q) &&
        !m.fileName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [materials, kindFilter, classroomFilter, search]);

  function resetUploadForm() {
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    activeXhrRef.current?.abort();
    activeXhrRef.current = null;
    setSelectedFile(null);
    setTitle("");
    setDescription("");
    setTopicTag(defaultTopic);
    setVisibility("ALL");
    setClassroomId(classrooms[0]?.id ?? "");
    setTargetStudentId(students[0]?.id ?? "");
    setOptimizeMedia(true);
    setUploadError(null);
    setUploadPhase("idle");
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function pickFile(file: File | null) {
    setUploadError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const detectedKind = detectMaterialKind(file.name, file.type);
    if (!detectedKind) {
      setUploadError(t.materials.unsupportedType);
      return;
    }
    const allowedMb = maxAllowedMbForKind(detectedKind);
    if (file.size > allowedMb * 1024 * 1024) {
      setUploadError(t.materials.fileTooLarge.replace("{max}", String(allowedMb)));
      return;
    }
    // Reject files that fall into a misconfigured dead zone (larger than local limit yet not > Drive threshold)
    const canRouteDrive = canUseDriveForKind(detectedKind);
    if (file.size > localMaxBytes && (!canRouteDrive || file.size <= driveThresholdBytes)) {
      setUploadError(t.materials.fileTooLarge.replace("{max}", String(maxUploadSizeMb)));
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(stripFileExtension(file.name));
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    pickFile(file);
  }

  function cancelActiveUpload() {
    uploadAbortRef.current?.abort();
    activeXhrRef.current?.abort();
  }

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;

    const detectedKind = detectMaterialKind(selectedFile.name, selectedFile.type);
    if (!detectedKind) {
      setUploadError(t.materials.unsupportedType);
      return;
    }
    const allowedMb = maxAllowedMbForKind(detectedKind);
    if (selectedFile.size > allowedMb * 1024 * 1024) {
      setUploadError(t.materials.fileTooLarge.replace("{max}", String(allowedMb)));
      return;
    }

    if (visibility === "CLASSROOM" && !classroomId) {
      setUploadError(t.audience.selectClassroomError);
      return;
    }
    if (visibility === "DIRECT_STUDENT" && !targetStudentId) {
      setUploadError(t.audience.selectStudentError);
      return;
    }

    const abortController = new AbortController();
    uploadAbortRef.current = abortController;
    setUploading(true);
    setUploadError(null);
    setUploadProgress(0);

    try {
      let fileToUpload = selectedFile;
      let savedCompression: { originalBytes: number; finalBytes: number } | null = null;

      if (optimizeMedia && (detectedKind === "IMAGE" || detectedKind === "VIDEO")) {
        setUploadPhase("compressing");
        setUploadProgress(0);
        const result =
          detectedKind === "IMAGE"
            ? await compressImageFile(selectedFile)
            : await compressVideoFile(selectedFile, {
                onProgress: (pct) => setUploadProgress(pct),
                signal: abortController.signal,
              });
        fileToUpload = result.file;
        if (result.compressed) {
          savedCompression = {
            originalBytes: result.originalBytes,
            finalBytes: result.finalBytes,
          };
        }
      }

      if (abortController.signal.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      const finalKind = detectMaterialKind(fileToUpload.name, fileToUpload.type) ?? detectedKind;
      const useDrive =
        canUseDriveForKind(finalKind) &&
        (finalKind === "VIDEO" || finalKind === "DOCUMENT") &&
        fileToUpload.size > driveThresholdBytes &&
        fileToUpload.size <= driveMaxBytes;

      setUploadPhase("uploading");
      setUploadProgress(0);

      const resolvedTitle = title.trim() || stripFileExtension(fileToUpload.name);
      const resolvedTopic = topicTag.trim() || defaultTopic;

      let createdMaterial: MaterialItem | null = null;

      if (useDrive && (finalKind === "VIDEO" || finalKind === "DOCUMENT")) {
        const res = await uploadFileToDriveChunked({
          file: fileToUpload,
          category: finalKind,
          material: {
            title: resolvedTitle,
            description: description.trim(),
            topicTag: resolvedTopic,
            visibility,
            classroomId: visibility === "CLASSROOM" ? classroomId || null : null,
            targetStudentId: visibility === "DIRECT_STUDENT" ? targetStudentId || null : null,
          },
          onProgress: (pct) => setUploadProgress(pct),
          signal: abortController.signal,
        });
        createdMaterial = (res.material as MaterialItem) ?? null;
      } else {
        if (fileToUpload.size > localMaxBytes) {
          throw new Error(t.materials.fileTooLarge.replace("{max}", String(maxUploadSizeMb)));
        }
        const fd = new FormData();
        fd.append("file", fileToUpload);
        fd.append("title", resolvedTitle);
        fd.append("description", description.trim());
        fd.append("topicTag", resolvedTopic);
        fd.append("visibility", visibility);
        if (visibility === "CLASSROOM" && classroomId) {
          fd.append("classroomId", classroomId);
        }
        if (visibility === "DIRECT_STUDENT" && targetStudentId) {
          fd.append("targetStudentId", targetStudentId);
        }

        createdMaterial = await new Promise<MaterialItem>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          activeXhrRef.current = xhr;
          xhr.open("POST", "/api/materials");
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && ev.total > 0) {
              setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
            }
          };
          xhr.onload = () => {
            activeXhrRef.current = null;
            try {
              const data = JSON.parse(xhr.responseText || "{}");
              if (xhr.status >= 200 && xhr.status < 300 && data.material) {
                resolve(data.material as MaterialItem);
              } else {
                reject(new Error(data.error ?? t.materials.uploadFailed));
              }
            } catch {
              reject(new Error(t.materials.uploadFailed));
            }
          };
          xhr.onerror = () => {
            activeXhrRef.current = null;
            reject(new Error(t.materials.networkUploadError));
          };
          xhr.onabort = () => {
            activeXhrRef.current = null;
            reject(new DOMException("Aborted", "AbortError"));
          };
          xhr.send(fd);
        });
      }

      if (createdMaterial) {
        setMaterials((prev) => [createdMaterial!, ...prev]);
        setUploadOpen(false);
        resetUploadForm();
        setToast(
          savedCompression
            ? t.materials.uploadSuccessOptimized
                .replace("{from}", formatFileSize(savedCompression.originalBytes))
                .replace("{to}", formatFileSize(savedCompression.finalBytes))
            : t.materials.uploadSuccess,
        );
        setTimeout(() => setToast(null), 4000);
      }
    } catch (err) {
      if (
        abortController.signal.aborted ||
        (err instanceof Error &&
          (err.name === "AbortError" || err.name === "ConversionCanceledError"))
      ) {
        setUploadError(t.materials.uploadCancelled);
      } else {
        setUploadError(err instanceof Error ? err.message : t.materials.uploadFailed);
      }
      setUploadProgress(null);
    } finally {
      uploadAbortRef.current = null;
      activeXhrRef.current = null;
      setUploading(false);
      setUploadPhase("idle");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/materials/${deleteTarget.id}`, { method: "DELETE" });
      if (res.ok) {
        setMaterials((prev) => prev.filter((m) => m.id !== deleteTarget.id));
        if (previewItem?.id === deleteTarget.id) setPreviewItem(null);
        setDeleteTarget(null);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setActionError(data.error ?? t.materials.deleteError);
        setDeleteTarget(null);
      }
    } catch {
      setActionError(t.materials.deleteError);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editTarget || !editTitle.trim()) return;
    setEditBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/materials/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          topicTag: editTopic.trim() || defaultTopic,
          description: editDesc.trim(),
          visibility: editVisibility,
          classroomId: editVisibility === "CLASSROOM" ? editClassroomId || null : null,
          targetStudentId: editVisibility === "DIRECT_STUDENT" ? editStudentId || null : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setMaterials((prev) =>
          prev.map((m) => (m.id === editTarget.id ? { ...m, ...data.material } : m)),
        );
        setEditTarget(null);
        setToast(t.materials.materialUpdated);
        setTimeout(() => setToast(null), 3000);
      } else {
        setActionError(data.error ?? t.materials.updateError);
      }
    } catch {
      setActionError(t.materials.updateError);
    } finally {
      setEditBusy(false);
    }
  }

  async function shareToClassroom(e: FormEvent) {
    e.preventDefault();
    if (!shareTarget || !shareClassroomId) return;
    setShareBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/classrooms/${shareClassroomId}/announcements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${t.classrooms.shareMaterialPrefix}: ${shareTarget.title}`,
          body: `${shareTarget.description ? `${shareTarget.description}\n\n` : ""}${shareTarget.fileName} — /materials`,
          pinned: false,
        }),
      });
      if (res.ok) {
        setShareTarget(null);
        setToast(t.materials.sharedToClass);
        setTimeout(() => setToast(null), 3000);
      } else {
        const data = await res.json().catch(() => ({}));
        setActionError(data.error ?? t.materials.shareError);
      }
    } catch {
      setActionError(t.materials.shareError);
    } finally {
      setShareBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.materials.eyebrow}
        title={t.materials.title}
        subtitle={t.materials.subtitle}
        actions={
          canUpload ? (
            <Button
              variation="primary"
              onClick={() => {
                resetUploadForm();
                setUploadOpen(true);
              }}
            >
              <Upload className="mr-1.5 h-4 w-4" /> {t.materials.uploadBtn}
            </Button>
          ) : undefined
        }
      />

      {toast && <Alert variation="success">{toast}</Alert>}
      {actionError && (
        <Alert variation="error" isDismissible onDismiss={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}

      {/* Filter & Search Bar */}
      <Card variation="outlined" padding="0.875rem">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(["ALL", "DOCUMENT", "IMAGE", "AUDIO", "VIDEO"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`min-h-[38px] rounded-full px-3 py-1 text-xs font-bold transition sm:min-h-0 ${
                  kindFilter === k
                    ? "vibe-brand-bg"
                    : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                {k === "ALL" ? t.materials.allTypes : kindLabels[k]}
              </button>
            ))}
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <select
              value={classroomFilter}
              onChange={(e) => setClassroomFilter(e.target.value)}
              className="min-h-[40px] w-full min-w-0 max-w-full rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1.5 text-xs font-semibold text-vibe-ink focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:min-h-0 sm:w-auto"
              aria-label={t.materials.classroomLabel}
            >
              <option value="ALL">{t.materials.allClassrooms}</option>
              <option value="SHARED">{t.audience.allStudents}</option>
              <option value="GENERAL_STUDENTS">{t.audience.oneOnOneStudents}</option>
              <option value="DIRECT_STUDENT">{t.audience.specificStudent}</option>
              {canUpload && <option value="PRIVATE">{t.audience.privateOnly}</option>}
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <div className="relative w-full sm:w-auto">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-vibe-dim" />
              <input
                type="text"
                placeholder={t.materials.searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-vibe-border bg-vibe-canvas py-1.5 pl-8 pr-3 text-xs text-vibe-ink focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:min-h-0 sm:w-56"
              />
            </div>
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-6 w-6" />}
          title={t.materials.emptyTitle}
          description={
            canUpload
              ? t.materials.emptyDescTeacher
              : t.materials.emptyDescStudent
          }
          action={
            canUpload ? (
              <Button
                variation="primary"
                onClick={() => {
                  resetUploadForm();
                  setUploadOpen(true);
                }}
              >
                <Upload className="mr-1.5 h-4 w-4" /> {t.materials.uploadBtn}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const meta = KIND_META[item.kind];
            const Icon = meta.icon;
            return (
              <Card
                key={item.id}
                variation="outlined"
                padding="1.25rem"
                className="flex flex-col justify-between transition hover:border-[var(--vibe-primary,#1D4E89)] hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: meta.accent }}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Badge size="small" variation={meta.badge}>
                        {kindLabels[item.kind]}
                      </Badge>
                      <Badge size="small">
                        {formatAudienceBadgeLabel(
                          item.visibility,
                          item.classroomTitle,
                          item.targetStudentName,
                          t,
                        )}
                      </Badge>
                    </div>
                  </div>

                  {item.kind === "IMAGE" && (
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      className="mt-3 block h-36 w-full overflow-hidden rounded-lg border border-vibe-border bg-vibe-canvas"
                    >
                      <img
                        src={`/api/files/${item.fileAssetId}`}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition hover:scale-105"
                      />
                    </button>
                  )}

                  <h3 className="mt-3 text-base font-extrabold leading-snug text-vibe-ink">
                    {item.title}
                  </h3>
                  {item.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-vibe-sub">{item.description}</p>
                  )}
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-vibe-dim">
                    <span>{formatFileSize(item.sizeBytes)}</span>
                    <span>·</span>
                    <span className="truncate max-w-[180px]">{item.topicTag}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-vibe-dim">
                    {t.materials.uploadedBy} {item.uploaderName} · {formatDateShort(item.createdAt, locale)}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="small" onClick={() => setPreviewItem(item)}>
                      <Eye className="mr-1 h-3.5 w-3.5" /> {t.materials.preview}
                    </Button>
                    {(item.kind === "AUDIO" || item.kind === "VIDEO") && item.hasTranscript && (
                      <Link
                        href={`/materials/${item.id}/dictation`}
                        className="vibe-btn-secondary vibe-btn-sm"
                      >
                        <Headphones className="h-3.5 w-3.5" /> {t.dictation.shortBtn}
                      </Link>
                    )}
                    <a
                      href={`/api/files/${item.fileAssetId}?download=1`}
                      className="vibe-btn-secondary vibe-btn-sm"
                    >
                      <Download className="h-3.5 w-3.5" /> {t.materials.download}
                    </a>
                  </div>
                  {item.canDelete && (
                    <div className="flex items-center gap-1">
                      {classrooms.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setShareTarget(item);
                            setShareClassroomId(item.classroomId ?? classrooms[0]?.id ?? "");
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-sub transition hover:bg-vibe-muted hover:text-[var(--vibe-primary,#1D4E89)]"
                          aria-label={t.materials.shareToClass}
                          title={t.materials.shareToClass}
                        >
                          <Megaphone className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditTarget(item);
                          setEditTitle(item.title);
                          setEditTopic(item.topicTag);
                          setEditDesc(item.description);
                          setEditVisibility(normalizeAudienceScope(item.visibility));
                          setEditClassroomId(item.classroomId ?? classrooms[0]?.id ?? "");
                          setEditStudentId(item.targetStudentId ?? students[0]?.id ?? "");
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-sub transition hover:bg-vibe-muted hover:text-[var(--vibe-primary,#1D4E89)]"
                        aria-label={t.materials.editMaterial}
                        title={t.materials.editMaterial}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50/70 text-red-600 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-400"
                        aria-label={`${t.common.delete} ${item.title}`}
                        title={t.common.delete}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Upload Modal */}
      <ModalDialog
        open={uploadOpen}
        onClose={() => {
          if (!uploading) setUploadOpen(false);
        }}
        title={t.materials.uploadModalTitle}
        subtitle={t.materials.uploadModalSub}
      >
        <form onSubmit={handleUpload}>
          <Flex direction="column" gap="1rem">
            {uploadError && <Alert variation="error">{uploadError}</Alert>}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition sm:p-5 ${
                dragging
                  ? "border-[var(--vibe-primary,#1D4E89)] bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))]"
                  : "border-vibe-border bg-vibe-canvas hover:border-[var(--vibe-primary,#1D4E89)]"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={MATERIAL_ACCEPT_ATTR}
                className="hidden"
                onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              />
              <Upload className="mx-auto mb-2 h-6 w-6 text-[var(--vibe-primary,#1D4E89)]" />
              {selectedFile ? (
                <div>
                  <div className="break-words text-sm font-bold text-vibe-ink">{selectedFile.name}</div>
                  <div className="mt-0.5 font-mono text-xs text-vibe-sub">
                    {formatFileSize(selectedFile.size)} · {t.materials.changeFile}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-sm font-bold text-vibe-ink">{t.materials.dropPrompt}</div>
                  <div className="mt-1 text-xs text-vibe-dim">{t.materials.supportedHint}</div>
                </div>
              )}
            </div>

            <TextField
              label={t.materials.titleLabel}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <TextField
              label={t.materials.topicLabel}
              value={topicTag}
              onChange={(e) => setTopicTag(e.target.value)}
            />
            <AudienceSelector
              scope={visibility}
              classroomId={classroomId}
              studentId={targetStudentId}
              classrooms={classrooms}
              students={students}
              onScopeChange={setVisibility}
              onClassroomChange={setClassroomId}
              onStudentChange={setTargetStudentId}
            />
            <TextAreaField
              label={t.materials.descriptionLabel}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />

            {selectedFile &&
              (() => {
                const kind = detectMaterialKind(selectedFile.name, selectedFile.type);
                const isRasterImg =
                  kind === "IMAGE" && !/\.(svg|gif)$/i.test(selectedFile.name);
                return kind === "VIDEO" || isRasterImg;
              })() && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-vibe-border bg-vibe-canvas p-3">
                  <input
                    type="checkbox"
                    checked={optimizeMedia}
                    disabled={uploading}
                    onChange={(e) => setOptimizeMedia(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-vibe-border accent-[var(--vibe-primary,#1D4E89)]"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-vibe-ink">
                      {t.materials.optimizeMediaLabel}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-vibe-sub">
                      {t.materials.optimizeMediaHint}
                    </span>
                  </span>
                </label>
              )}

            {uploadProgress != null && (
              <div className="space-y-1">
                <div className="flex justify-between font-mono text-[11px] font-bold text-vibe-sub">
                  <span>
                    {uploadPhase === "compressing"
                      ? t.materials.optimizingMedia
                      : t.materials.uploading}
                  </span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-vibe-muted">
                  <div
                    className="h-full rounded-full bg-[var(--vibe-primary,#1D4E89)] transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button
                type="button"
                onClick={() => {
                  if (uploading) {
                    cancelActiveUpload();
                  } else {
                    setUploadOpen(false);
                  }
                }}
              >
                {uploading ? t.materials.cancelUpload : t.common.cancel}
              </Button>
              <Button
                type="submit"
                variation="primary"
                isLoading={uploading}
                isDisabled={!selectedFile || uploading}
              >
                {uploading
                  ? uploadPhase === "compressing"
                    ? t.materials.optimizingMedia
                    : t.materials.uploading
                  : t.materials.uploadBtn}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      {/* Preview Modal */}
      <ModalDialog
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.title ?? ""}
        subtitle={
          previewItem
            ? `${previewItem.fileName} · ${formatFileSize(previewItem.sizeBytes)}`
            : ""
        }
        size="lg"
      >
        {previewItem && (
          <div className="space-y-4">
            {previewItem.kind === "IMAGE" ? (
              <div className="flex min-h-[160px] max-h-[65vh] items-center justify-center overflow-auto rounded-xl border border-vibe-border bg-vibe-canvas p-3">
                <VibeZoomableImage
                  src={`/api/files/${previewItem.fileAssetId}`}
                  alt={previewItem.title}
                  className="max-h-[60vh] w-auto rounded object-contain"
                />
              </div>
            ) : previewItem.kind === "AUDIO" ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-4">
                  <VibeMediaPlayer
                    kind="audio"
                    src={`/api/files/${previewItem.fileAssetId}`}
                    mimeType={previewItem.mimeType}
                    title={previewItem.title}
                    captionsSrc={
                      previewHasTranscript
                        ? `/api/files/${previewItem.fileAssetId}/captions.vtt`
                        : null
                    }
                    playerRef={previewPlayerRef}
                    onTimeUpdateSec={setPreviewTimeSec}
                  />
                </div>
                <SyncedTranscriptPanel
                  fileAssetId={previewItem.fileAssetId}
                  dictationHref={`/materials/${previewItem.id}/dictation`}
                  canManage={previewItem.canDelete || canUpload}
                  transcriptionEnabled={transcriptionEnabled}
                  vocabEnabled={vocabEnabled}
                  currentTimeSec={previewTimeSec}
                  onSeekTo={(sec) => {
                    const player = previewPlayerRef.current;
                    if (player) {
                      player.currentTime = sec;
                      void player.play();
                    }
                  }}
                  onTranscriptReadyChange={(ready) => {
                    setPreviewHasTranscript(ready);
                    if (ready && !previewItem.hasTranscript) {
                      setMaterials((prev) =>
                        prev.map((m) =>
                          m.id === previewItem.id ? { ...m, hasTranscript: true } : m,
                        ),
                      );
                    }
                  }}
                />
              </div>
            ) : previewItem.kind === "VIDEO" ? (
              <div className="space-y-4">
                <VibeMediaPlayer
                  kind="video"
                  src={`/api/files/${previewItem.fileAssetId}`}
                  mimeType={previewItem.mimeType}
                  title={previewItem.title}
                  captionsSrc={
                    previewHasTranscript
                      ? `/api/files/${previewItem.fileAssetId}/captions.vtt`
                      : null
                  }
                  playerRef={previewPlayerRef}
                  onTimeUpdateSec={setPreviewTimeSec}
                />
                <SyncedTranscriptPanel
                  fileAssetId={previewItem.fileAssetId}
                  dictationHref={`/materials/${previewItem.id}/dictation`}
                  canManage={previewItem.canDelete || canUpload}
                  transcriptionEnabled={transcriptionEnabled}
                  vocabEnabled={vocabEnabled}
                  currentTimeSec={previewTimeSec}
                  onSeekTo={(sec) => {
                    const player = previewPlayerRef.current;
                    if (player) {
                      player.currentTime = sec;
                      void player.play();
                    }
                  }}
                  onTranscriptReadyChange={(ready) => {
                    setPreviewHasTranscript(ready);
                    if (ready && !previewItem.hasTranscript) {
                      setMaterials((prev) =>
                        prev.map((m) =>
                          m.id === previewItem.id ? { ...m, hasTranscript: true } : m,
                        ),
                      );
                    }
                  }}
                />
              </div>
            ) : (
              <VibeDocumentViewer
                fileId={previewItem.fileAssetId}
                fileName={previewItem.fileName}
                mimeType={previewItem.mimeType}
                title={previewItem.title}
              />
            )}

            {previewItem.description && (
              <p className="text-sm text-vibe-sub">{previewItem.description}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-3">
              <div>
                {previewItem.canDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      const itemToDelete = previewItem;
                      setPreviewItem(null);
                      setDeleteTarget(itemToDelete);
                    }}
                    className="inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300 sm:min-h-[2.125rem]"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> {t.common.delete}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`/api/files/${previewItem.fileAssetId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> {t.materials.openInNewTab}
                </a>
                <a
                  href={`/api/files/${previewItem.fileAssetId}?download=1`}
                  className="vibe-btn-primary vibe-btn-sm"
                >
                  <Download className="h-3.5 w-3.5" /> {t.materials.download}
                </a>
              </div>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Edit Material Modal */}
      <ModalDialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={t.materials.editMaterial}
        subtitle={editTarget?.fileName ?? ""}
      >
        <form onSubmit={saveEdit}>
          <Flex direction="column" gap="1rem">
            <TextField
              label={t.materials.titleLabel}
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />
            <TextField
              label={t.materials.topicLabel}
              value={editTopic}
              onChange={(e) => setEditTopic(e.target.value)}
            />
            <AudienceSelector
              scope={editVisibility}
              classroomId={editClassroomId}
              studentId={editStudentId}
              classrooms={classrooms}
              students={students}
              onScopeChange={setEditVisibility}
              onClassroomChange={setEditClassroomId}
              onStudentChange={setEditStudentId}
            />
            <TextAreaField
              label={t.materials.descriptionLabel}
              rows={2}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
            />
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button type="button" onClick={() => setEditTarget(null)}>{t.common.cancel}</Button>
              <Button type="submit" variation="primary" isLoading={editBusy}>
                {t.materials.saveMaterial}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      {/* Share to Classroom Announcement Modal */}
      <ModalDialog
        open={Boolean(shareTarget)}
        onClose={() => setShareTarget(null)}
        title={t.materials.shareToClass}
        subtitle={shareTarget?.title ?? ""}
      >
        <form onSubmit={shareToClassroom}>
          <Flex direction="column" gap="1rem">
            <SelectField
              label={t.materials.classroomLabel}
              value={shareClassroomId}
              onChange={(e) => setShareClassroomId(e.target.value)}
            >
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </SelectField>
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button type="button" onClick={() => setShareTarget(null)}>{t.common.cancel}</Button>
              <Button type="submit" variation="primary" isLoading={shareBusy}>
                {t.materials.shareToClass}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title={t.materials.deleteConfirmTitle}
        subtitle={deleteTarget?.title ?? ""}
      >
        <div className="space-y-4">
          <p className="text-sm text-vibe-sub">{t.materials.deleteConfirmBody}</p>
          <div className="flex justify-end gap-2.5">
            <Button isDisabled={deleting} onClick={() => setDeleteTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button variation="destructive" isLoading={deleting} onClick={confirmDelete}>
              {t.common.delete}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
