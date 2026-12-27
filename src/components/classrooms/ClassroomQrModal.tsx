"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button, Flex, Text } from "@aws-amplify/ui-react";
import { Check, Copy, Download, QrCode } from "lucide-react";
import { ModalDialog } from "@/components/ui";

export function ClassroomQrModal({
  open,
  onClose,
  classroomTitle,
  joinCode,
  joinEnabled,
}: {
  open: boolean;
  onClose: () => void;
  classroomTitle: string;
  joinCode: string;
  joinEnabled: boolean;
}) {
  const [dataUrl, setDataUrl] = useState<string>("");
  const [joinUrl, setJoinUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const url = `${window.location.origin}/classrooms/join?code=${encodeURIComponent(joinCode)}`;
    setJoinUrl(url);
    QRCode.toDataURL(url, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0F172A", light: "#FFFFFF" },
    })
      .then((res) => setDataUrl(res))
      .catch(() => setDataUrl(""));
  }, [open, joinCode]);

  function copyLink() {
    navigator.clipboard?.writeText(joinUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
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
      ctx.fillText("VIBELMS · SCAN TO JOIN CLASSROOM", 320, 74);

      ctx.fillStyle = "#0F172A";
      ctx.font = "bold 28px system-ui, sans-serif";
      ctx.fillText(classroomTitle.slice(0, 38), 320, 122);

      ctx.drawImage(img, 120, 160, 400, 400);

      ctx.fillStyle = "#64748B";
      ctx.font = "600 18px system-ui, sans-serif";
      ctx.fillText("Or enter join code:", 320, 616);

      ctx.fillStyle = "#1D4E89";
      ctx.font = "bold 52px ui-monospace, monospace";
      ctx.fillText(joinCode, 320, 682);

      const link = document.createElement("a");
      link.download = `VibeLMS-${joinCode}-QR.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    };
    img.src = dataUrl;
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Classroom QR Code"
      subtitle="Project this on screen or print it so students can join instantly with their phone camera."
    >
      <div className="flex flex-col items-center space-y-4">
        {!joinEnabled && (
          <div className="w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-center text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            Joining by code is currently disabled in Classroom Settings.
          </div>
        )}

        <div className="rounded-2xl border border-vibe-border bg-white p-4 shadow-sm">
          {dataUrl ? (
            <img src={dataUrl} alt={`QR code for ${joinCode}`} className="h-64 w-64" />
          ) : (
            <div className="flex h-64 w-64 items-center justify-center text-slate-400">
              <QrCode className="h-10 w-10 animate-pulse" />
            </div>
          )}
        </div>

        <div className="text-center">
          <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
            Join Code
          </div>
          <div className="font-mono text-3xl font-extrabold tracking-widest text-[#1D4E89] dark:text-[#60A5FA]">
            {joinCode}
          </div>
          <Text fontSize="0.72rem" variation="tertiary" className="mt-1 block break-all">
            {joinUrl}
          </Text>
        </div>

        <Flex gap="0.5rem" wrap="wrap" justifyContent="center">
          <Button size="small" onClick={copyLink}>
            {copied ? (
              <>
                <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-600" /> Copied Link
              </>
            ) : (
              <>
                <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy Link
              </>
            )}
          </Button>
          <Button size="small" variation="primary" onClick={downloadCardPng} isDisabled={!dataUrl}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> Download Printable PNG
          </Button>
        </Flex>
      </div>
    </ModalDialog>
  );
}
