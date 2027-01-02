"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

function PdfViewerLoadingFallback() {
  const { t } = useLocale();
  return (
    <div
      role="status"
      aria-label={t.common.loading}
      className="flex h-[55vh] min-h-[320px] items-center justify-center rounded-xl border border-vibe-border bg-vibe-canvas"
    >
      <Loader2 className="h-7 w-7 animate-spin text-vibe-brand" />
    </div>
  );
}

const PdfCanvasViewer = dynamic(() => import("./PdfCanvasViewer"), {
  ssr: false,
  loading: PdfViewerLoadingFallback,
});

const OFFICE_EXT_RE = /\.(docx|pptx|xlsx|doc|ppt|xls)$/i;
const SLIDE_EXT_RE = /\.(pptx|ppt)$/i;

function isPdf(fileName: string, mimeType: string): boolean {
  return mimeType.toLowerCase().includes("pdf") || /\.pdf$/i.test(fileName);
}

function isPlainText(fileName: string, mimeType: string): boolean {
  return mimeType.toLowerCase().startsWith("text/plain") || /\.txt$/i.test(fileName);
}

function isOfficeDoc(fileName: string, mimeType: string): boolean {
  if (OFFICE_EXT_RE.test(fileName)) return true;
  const m = mimeType.toLowerCase();
  return (
    m.includes("wordprocessingml") ||
    m.includes("presentationml") ||
    m.includes("spreadsheetml") ||
    m === "application/msword" ||
    m === "application/vnd.ms-powerpoint" ||
    m === "application/vnd.ms-excel"
  );
}

function PlainTextViewer({
  fileUrl,
  downloadUrl,
}: {
  fileUrl: string;
  downloadUrl: string;
}) {
  const { t } = useLocale();
  const [content, setContent] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setContent(null);
    setFailed(false);
    const controller = new AbortController();
    fetch(fileUrl, { credentials: "include", signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("load failed");
        return res.text();
      })
      .then((txt) => setContent(txt))
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [fileUrl]);

  if (failed) {
    return (
      <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-xl border border-vibe-border bg-vibe-canvas p-6 text-center text-sm text-vibe-sub">
        <FileText className="h-8 w-8 text-vibe-brand" />
        <p>{t.materials.previewErrorFallback}</p>
        <a href={downloadUrl} className="vibe-btn-primary vibe-btn-sm">
          <Download className="h-3.5 w-3.5" />
          {t.materials.download}
        </a>
      </div>
    );
  }

  if (content === null) {
    return (
      <div
        role="status"
        aria-label={t.common.loading}
        className="flex h-[45vh] items-center justify-center rounded-xl border border-vibe-border bg-vibe-canvas"
      >
        <Loader2 className="h-6 w-6 animate-spin text-vibe-brand" />
      </div>
    );
  }

  return (
    <div className="max-h-[65vh] overflow-auto rounded-xl border border-vibe-border bg-vibe-canvas p-5">
      <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-vibe-ink">
        {content}
      </pre>
    </div>
  );
}

export function VibeDocumentViewer({
  fileId,
  fileName,
  mimeType = "",
  title,
  sizeBytes,
}: {
  fileId: string;
  fileName: string;
  mimeType?: string;
  title?: string;
  sizeBytes?: number;
}) {
  const { t } = useLocale();
  const directUrl = `/api/files/${fileId}`;
  const previewPdfUrl = `/api/files/${fileId}/preview-pdf`;
  const downloadUrl = `/api/files/${fileId}?download=1`;

  if (isPdf(fileName, mimeType)) {
    return (
      <PdfCanvasViewer
        pdfUrl={previewPdfUrl}
        downloadUrl={downloadUrl}
        title={title ?? fileName}
        initialMode="scroll"
        knownSizeBytes={sizeBytes}
      />
    );
  }

  if (isOfficeDoc(fileName, mimeType)) {
    const isPresentation =
      SLIDE_EXT_RE.test(fileName) || mimeType.toLowerCase().includes("presentation");
    return (
      <PdfCanvasViewer
        pdfUrl={previewPdfUrl}
        downloadUrl={downloadUrl}
        title={title ?? fileName}
        initialMode={isPresentation ? "single" : "scroll"}
      />
    );
  }

  if (isPlainText(fileName, mimeType)) {
    return <PlainTextViewer fileUrl={directUrl} downloadUrl={downloadUrl} />;
  }

  return (
    <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-6 text-center text-sm text-vibe-sub">
      <FileText className="mx-auto mb-2 h-8 w-8 text-vibe-brand" />
      <p>{t.materials.previewUnavailable}</p>
      <a href={downloadUrl} className="vibe-btn-primary vibe-btn-sm mt-3">
        <Download className="h-3.5 w-3.5" />
        {t.materials.download}
      </a>
    </div>
  );
}
