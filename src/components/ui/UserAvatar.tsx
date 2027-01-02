import { cn, getInitials } from "@/lib/utils";

export type UserAvatarSize = "xs" | "sm" | "md" | "lg" | "xl" | "2xl";

const USER_AVATAR_SIZES: Record<UserAvatarSize, string> = {
  xs: "h-6 w-6 text-[10px] font-bold",
  sm: "h-7 w-7 text-[11px] font-bold",
  md: "h-8 w-8 text-xs font-bold",
  lg: "h-9 w-9 text-xs font-bold",
  xl: "h-10 w-10 text-sm font-bold",
  "2xl": "h-20 w-20 text-xl font-extrabold sm:h-24 sm:w-24 sm:text-2xl",
};

export function UserAvatar({
  name,
  avatarFileId,
  avatarColor,
  size = "md",
  className,
}: {
  name: string;
  avatarFileId?: string | null;
  avatarColor?: string | null;
  size?: UserAvatarSize;
  className?: string;
}) {
  const sizeCls = USER_AVATAR_SIZES[size];
  if (avatarFileId) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- authenticated /api/files/* route with images.unoptimized
      <img
        src={`/api/files/${avatarFileId}`}
        alt={name}
        loading="lazy"
        decoding="async"
        className={cn(
          "shrink-0 rounded-full border border-vibe-border object-cover",
          sizeCls,
          className,
        )}
      />
    );
  }
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full text-white",
        sizeCls,
        className,
      )}
      style={{ backgroundColor: avatarColor || "var(--vibe-primary, #1D4E89)" }}
      aria-hidden="true"
    >
      {getInitials(name)}
    </div>
  );
}
