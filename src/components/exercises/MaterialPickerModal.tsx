"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, Badge } from "@aws-amplify/ui-react";
import {
  Check,
  FileText,
  Film,
  Headphones,
  Image as ImageIcon,
  Library,
  Loader2,
  Search,
} from "lucide-react";
import { EmptyState, ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatFileSize, type MaterialKind } from "@/lib/materials/helpers";

export interface PickedMaterial {
  id: string;
  title: string;
  fileAssetId: string;
  fileName: string;
  kind: MaterialKind;
  topicTag: string;
  sizeBytes: number;
}

const ALL_KINDS: MaterialKind[] = ["DOCUMENT", "AUDIO", "VIDEO", "IMAGE"];

function MaterialKindIcon({ kind }: { kind: MaterialKind }) {
  if (kind === "AUDIO") return <Headphones className="h-4 w-4 shrink-0 text-vibe-secondary" />;
  if (kind === "VIDEO") return <Film className="h-4 w-4 shrink-0 text-vibe-brand" />;
  if (kind === "IMAGE") return <ImageIcon className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  return <FileText className="h-4 w-4 shrink-0 text-vibe-brand" />;
}

export function MaterialPickerModal({
  open,
  onClose,
  onSelect,
  allowedKinds = ALL_KINDS,
  selectedFileAssetId = null,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (material: PickedMaterial) => void;
  allowedKinds?: MaterialKind[];
  selectedFileAssetId?: string | null;
}) {
  const { t } = useLocale();
  const [items, setItems] = useState<PickedMaterial[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"ALL" | MaterialKind>("ALL");

  const allowedSet = useMemo(() => new Set<MaterialKind>(allowedKinds), [allowedKinds]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setQuery("");
    setKindFilter("ALL");
    fetch("/api/materials", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error ?? t.exercises.pickMaterialLoadError);
        }
        return (Array.isArray(data.materials) ? data.materials : []) as PickedMaterial[];
      })
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t.exercises.pickMaterialLoadError);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, t.exercises.pickMaterialLoadError]);

  const kindLabels: Record<MaterialKind, string> = {
    DOCUMENT: t.materials.typeDocument,
    IMAGE: t.materials.typeImage,
    AUDIO: t.materials.typeAudio,
    VIDEO: t.materials.typeVideo,
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (!allowedSet.has(item.kind)) return false;
      if (kindFilter !== "ALL" && item.kind !== kindFilter) return false;
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.fileName.toLowerCase().includes(q) &&
        !item.topicTag.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, allowedSet, kindFilter, query]);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t.exercises.pickMaterialTitle}
      subtitle={t.exercises.pickMaterialSub}
      size="lg"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-vibe-dim" />
            <input
              type="text"
              enterKeyHint="search"
              aria-label={t.materials.searchPlaceholder}
              placeholder={t.materials.searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="vibe-input vibe-input-sm pl-9"
            />
          </div>
          {allowedKinds.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={kindFilter === "ALL"}
                onClick={() => setKindFilter("ALL")}
                className={kindFilter === "ALL" ? "vibe-pill vibe-pill-active" : "vibe-pill"}
              >
                {t.materials.allTypes}
              </button>
              {allowedKinds.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kindFilter === k}
                  onClick={() => setKindFilter(k)}
                  className={kindFilter === k ? "vibe-pill vibe-pill-active" : "vibe-pill"}
                >
                  {kindLabels[k]}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <Alert variation="error">{error}</Alert>}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-vibe-sub">
            <Loader2 className="h-4 w-4 animate-spin text-vibe-brand" />
            <span>{t.common.loading}</span>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Library className="h-8 w-8 text-vibe-dim" />}
            title={t.exercises.pickMaterialEmpty}
          />
        ) : (
          <div className="max-h-[52vh] divide-y divide-vibe-border overflow-y-auto rounded-xl border border-vibe-border bg-vibe-canvas">
            {filtered.map((item) => {
              const isSelected = selectedFileAssetId === item.fileAssetId;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 transition hover:bg-vibe-surface"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <div className="mt-0.5 rounded-lg border border-vibe-border bg-vibe-surface p-1.5">
                      <MaterialKindIcon kind={item.kind} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-vibe-ink">
                          {item.title}
                        </span>
                        <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                          {kindLabels[item.kind]}
                        </Badge>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-tabular text-xs text-vibe-sub">
                        <span className="truncate max-w-[260px]">{item.fileName}</span>
                        <span>·</span>
                        <span className="font-mono">{formatFileSize(item.sizeBytes)}</span>
                        {item.topicTag && (
                          <>
                            <span>·</span>
                            <span className="truncate max-w-[140px]">{item.topicTag}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(item);
                      onClose();
                    }}
                    className={
                      isSelected
                        ? "vibe-btn-secondary vibe-btn-sm shrink-0"
                        : "vibe-btn-primary vibe-btn-sm shrink-0"
                    }
                  >
                    {isSelected && <Check className="h-3.5 w-3.5" />}
                    {t.exercises.pickMaterialSelectBtn}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
