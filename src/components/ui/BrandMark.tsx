import { GraduationCap } from "lucide-react";
import { cn } from "@/lib/utils";

export type BrandMarkSize = "sm" | "md" | "lg";

const BRAND_MARK_SIZES: Record<BrandMarkSize, { box: string; icon: string }> = {
  sm: { box: "h-10 w-10 rounded-xl", icon: "h-5 w-5" },
  md: { box: "h-12 w-12 rounded-xl shadow-sm", icon: "h-6 w-6" },
  lg: { box: "h-14 w-14 rounded-2xl shadow-sm", icon: "h-7 w-7" },
};

export function BrandMark({
  brandName,
  logoFileId,
  src,
  size = "md",
  className,
}: {
  brandName: string;
  logoFileId?: string | null;
  src?: string | null;
  size?: BrandMarkSize;
  className?: string;
}) {
  const { box, icon } = BRAND_MARK_SIZES[size];
  const imgSrc = src ?? (logoFileId ? `/api/files/${logoFileId}` : null);
  if (imgSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- authenticated /api/files/* route with images.unoptimized
      <img
        src={imgSrc}
        alt={brandName}
        decoding="async"
        className={cn(
          "shrink-0 border border-vibe-border bg-white object-contain",
          box,
          className,
        )}
      />
    );
  }
  return (
    <div
      className={cn(
        "vibe-brand-bg flex shrink-0 items-center justify-center text-white",
        box,
        className,
      )}
      aria-hidden="true"
    >
      <GraduationCap className={icon} />
    </div>
  );
}
