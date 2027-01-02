"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Text } from "@aws-amplify/ui-react";
import { Check, Copy, Download, QrCode } from "lucide-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";

export function ClassroomQrModal({
  open,
  onClose,
  classroomTitle,
  joinCode,
  joinEnabled,
  mode = "classroom",
  entityName,
}: {
  open: boolean;
  onClose: () => void;
  classroomTitle: string;
  joinCode: string;
  joinEnabled: boolean;
  mode?: "classroom" | "teacher";
  entityName?: string;
}) {
  const { t } = useLocale();
  const isTeacherMode = mode === "teacher";
  const displayName = (entityName ?? classroomTitle).slice(0, 38);
  const [dataUrl, setDataUrl] = useState<string>("");
  const [joinUrl, setJoinUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const url = `${window.location.origin}/classrooms/join?code=${encodeURIComponent(joinCode)}`;
    setJoinUrl(url);
    import("qrcode")
      .then((mod) =>
        mod.default.toDataURL(url, {
          width: 320,
          margin: 2,
          errorCorrectionLevel: "M",
          color: { dark: "#0F172A", light: "#FFFFFF" },
        }),
      )
      .then((res) => {
        if (!cancelled) setDataUrl(res);
      })
      .catch(() => {
        if (!cancelled) setDataUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [open, joinCode]);

  async function copyLink() {
    try {
      await navigator.clipboard?.writeText(joinUrl);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 1800);
    } catch {
      // Clipboard unavailable in insecure context
    }
  }

  function downloadCardPng() {
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 760;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = "#1D4E89";
      ctx.fillRect(0, 0, canvas.width, 18);

      ctx.fillStyle = "#0E7490";
      ctx.font = "bold 20px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        isTeacherMode ? t.classrooms.teacherQrModalTitle : t.classrooms.qrScanBanner,
        320,
        74,
      );

      ctx.fillStyle = "#0F172A";
      ctx.font = "bold 28px system-ui, sans-serif";
      ctx.fillText(displayName, 320, 122);

      ctx.drawImage(img, 120, 160, 400, 400);

      ctx.fillStyle = "#64748B";
      ctx.font = "600 18px system-ui, sans-serif";
      ctx.fillText(
        isTeacherMode ? t.classrooms.qrOrEnterTeacherCode : t.classrooms.qrOrEnterCode,
        320,
        616,
      );

      ctx.fillStyle = "#1D4E89";
      ctx.font = "bold 52px ui-monospace, monospace";
      ctx.fillText(joinCode, 320, 682);

      const link = document.createElement("a");
      link.download = isTeacherMode ? `teacher-${joinCode}-qr.png` : `class-${joinCode}-qr.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    };
    img.src = dataUrl;
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={isTeacherMode ? t.classrooms.teacherQrModalTitle : t.classrooms.qrModalTitle}
      subtitle={isTeacherMode ? t.classrooms.teacherQrModalSub : t.classrooms.qrModalSub}
    >
      <div className="flex flex-col items-center space-y-4">
        {!isTeacherMode && !joinEnabled && (
          <div className="w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-center text-xs font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
            {t.classrooms.qrDisabledNote}
          </div>
        )}

        <div className="w-full max-w-[216px] rounded-2xl border border-vibe-border bg-white p-2.5 shadow-sm sm:max-w-[280px] sm:p-4">
          {dataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- client-generated QR data URL
            <img src={dataUrl} alt={`QR ${joinCode}`} decoding="async" className="aspect-square w-full" />
          ) : (
            <div className="flex aspect-square w-full items-center justify-center text-vibe-dim">
              <QrCode className="h-10 w-10 animate-pulse" />
            </div>
          )}
        </div>

        <div className="w-full text-center">
          <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
            {isTeacherMode ? t.classrooms.teacherCodeTitle : t.classrooms.joinCodeHeading}
          </div>
          <div className="font-mono font-tabular text-2xl font-extrabold tracking-widest text-vibe-brand sm:text-3xl">
            {joinCode}
          </div>
          <Text fontSize="0.72rem" variation="tertiary" className="mt-1 block break-all">
            {joinUrl}
          </Text>
        </div>

        <div className="flex w-full flex-wrap items-center justify-center gap-2 border-t border-vibe-border pt-4">
          <Button type="button" onClick={copyLink}>
            {copied ? (
              <>
                <Check className="mr-1.5 h-4 w-4 text-emerald-600 dark:text-emerald-400" /> {t.classrooms.copiedLink}
              </>
            ) : (
              <>
                <Copy className="mr-1.5 h-4 w-4" /> {t.classrooms.copyLink}
              </>
            )}
          </Button>
          <Button type="button" variation="primary" onClick={downloadCardPng} isDisabled={!dataUrl}>
            <Download className="mr-1.5 h-4 w-4" />{" "}
            {isTeacherMode ? t.classrooms.teacherQrDownloadBtn : t.classrooms.downloadQrPng}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
