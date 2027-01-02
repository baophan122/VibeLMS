"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GraduationCap } from "lucide-react";
import { cn } from "@/lib/utils";

export type BrandMarkSize = "sm" | "md" | "lg";

export const WORDMARK_ASPECT_THRESHOLD = 1.45;

const BRAND_MARK_SIZES: Record<
  BrandMarkSize,
  { fallbackBox: string; imgBox: string; icon: string }
> = {
  sm: {
    fallbackBox: "h-10 w-10 rounded-xl",
    imgBox: "h-10 max-w-[168px] rounded-xl px-2 py-1",
    icon: "h-5 w-5",
  },
  md: {
    fallbackBox: "h-12 w-12 rounded-xl shadow-sm",
    imgBox: "h-12 max-w-[208px] rounded-xl px-2.5 py-1.5 shadow-sm",
    icon: "h-6 w-6",
  },
  lg: {
    fallbackBox: "h-14 w-14 rounded-2xl shadow-sm",
    imgBox: "h-14 max-w-[260px] rounded-2xl px-3 py-1.5 shadow-sm",
    icon: "h-7 w-7",
  },
};

const BRAND_LOCKUP_TYPOGRAPHY: Record<
  BrandMarkSize,
  { gap: string; name: string; tagline: string }
> = {
  sm: {
    gap: "gap-2 sm:gap-2.5",
    name: "text-base font-bold leading-tight tracking-tight text-vibe-ink",
    tagline: "text-[10px] font-semibold uppercase tracking-wider text-vibe-dim",
  },
  md: {
    gap: "gap-3",
    name: "text-base font-extrabold leading-tight tracking-tight text-vibe-ink",
    tagline: "text-[10px] font-semibold uppercase tracking-wider text-vibe-dim",
  },
  lg: {
    gap: "gap-2.5",
    name: "text-xl font-extrabold leading-tight tracking-tight text-vibe-ink",
    tagline: "text-xs font-semibold uppercase tracking-wider text-vibe-dim",
  },
};

export interface BrandMarkProps {
  brandName: string;
  logoFileId?: string | null;
  src?: string | null;
  size?: BrandMarkSize;
  className?: string;
  /** Allows the custom logo image to flex-shrink cleanly inside narrow mobile slots. */
  allowShrink?: boolean;
  onAspectDetected?: (aspectRatio: number) => void;
}

export function BrandMark({
  brandName,
  logoFileId,
  src,
  size = "md",
  className,
  allowShrink = false,
  onAspectDetected,
}: BrandMarkProps) {
  const { fallbackBox, imgBox, icon } = BRAND_MARK_SIZES[size];
  const imgSrc = src ?? (logoFileId ? `/api/files/${logoFileId}` : null);
  const imgRef = useRef<HTMLImageElement>(null);
  const onAspectDetectedRef = useRef(onAspectDetected);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    onAspectDetectedRef.current = onAspectDetected;
  }, [onAspectDetected]);

  const reportAspect = useCallback((img: HTMLImageElement | null) => {
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    onAspectDetectedRef.current?.(img.naturalWidth / img.naturalHeight);
  }, []);

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      reportAspect(img);
    }
  }, [imgSrc, reportAspect]);

  const showImage = Boolean(imgSrc) && failedSrc !== imgSrc;

  if (showImage && imgSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- authenticated /api/files/* route with images.unoptimized
      <img
        ref={imgRef}
        src={imgSrc}
        alt={brandName}
        decoding="async"
        onLoad={(e) => reportAspect(e.currentTarget)}
        onError={() => setFailedSrc(imgSrc)}
        className={cn(
          "w-auto bg-white/95 object-contain ring-1 ring-black/5 dark:bg-white/95 dark:ring-white/15",
          allowShrink ? "min-w-0 shrink" : "shrink-0",
          imgBox,
          className,
        )}
      />
    );
  }
  return (
    <div
      className={cn(
        "vibe-brand-bg flex shrink-0 items-center justify-center text-white",
        fallbackBox,
        className,
      )}
      aria-hidden="true"
    >
      <GraduationCap className={icon} />
    </div>
  );
}

export interface BrandLockupProps {
  brandName: string;
  brandTagline?: string | null;
  logoFileId?: string | null;
  src?: string | null;
  size?: BrandMarkSize;
  layout?: "row" | "stacked";
  className?: string;
  markClassName?: string;
  onAspectDetected?: (aspectRatio: number) => void;
}

export function BrandLockup({
  brandName,
  brandTagline,
  logoFileId,
  src,
  size = "md",
  layout = "row",
  className,
  markClassName,
  onAspectDetected,
}: BrandLockupProps) {
  const imgSrc = src ?? (logoFileId ? `/api/files/${logoFileId}` : null);
  const [aspectState, setAspectState] = useState<{ src: string; ratio: number } | null>(null);

  const handleAspectDetected = useCallback(
    (ratio: number) => {
      if (imgSrc) {
        setAspectState((prev) =>
          prev && prev.src === imgSrc && Math.abs(prev.ratio - ratio) < 0.01
            ? prev
            : { src: imgSrc, ratio },
        );
      }
      onAspectDetected?.(ratio);
    },
    [imgSrc, onAspectDetected],
  );

  const currentRatio = imgSrc && aspectState?.src === imgSrc ? aspectState.ratio : null;
  const isWordmark = currentRatio !== null && currentRatio >= WORDMARK_ASPECT_THRESHOLD;
  const hasTagline = Boolean(brandTagline && brandTagline.trim().length > 0);
  const typo = BRAND_LOCKUP_TYPOGRAPHY[size];
  const stacked = layout === "stacked" || isWordmark;

  return (
    <div
      className={cn(
        "min-w-0 max-w-full transition-all duration-150",
        stacked
          ? isWordmark
            ? "inline-flex w-fit flex-col items-center text-center"
            : "flex flex-col items-center text-center"
          : cn("flex items-center", typo.gap),
        layout === "stacked" && !isWordmark && "gap-2",
        className,
      )}
    >
      <div
        className={cn(
          "flex min-w-0 max-w-full items-center",
          isWordmark ? "w-auto justify-center" : "shrink-0",
          layout === "stacked" && "justify-center",
        )}
      >
        <BrandMark
          brandName={brandName}
          logoFileId={logoFileId}
          src={src}
          size={size}
          className={markClassName}
          allowShrink={isWordmark}
          onAspectDetected={handleAspectDetected}
        />
      </div>

      {(!isWordmark || hasTagline) && (
        <div
          className={cn(
            "min-w-0 max-w-full transition-opacity duration-150",
            isWordmark && hasTagline && "mt-2",
          )}
        >
          {!isWordmark && (
            <div className={cn("truncate", typo.name)}>{brandName}</div>
          )}
          {hasTagline && (
            <div className={cn("truncate", typo.tagline)}>{brandTagline}</div>
          )}
        </div>
      )}
    </div>
  );
}
