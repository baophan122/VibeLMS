"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  BookOpen,
  Calendar,
  ClipboardCheck,
  Award,
  Shield,
  Bell,
  LogOut,
  Menu,
  X,
  Layers,
  FolderOpen,
  User as UserIcon,
} from "lucide-react";
import { Badge, Button } from "@aws-amplify/ui-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  BrandLockup,
  UserAvatar,
  isTopOverlayLayer,
  popOverlayLayer,
  pushOverlayLayer,
} from "@/components/ui";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { QuickSearchButton } from "@/components/layout/QuickSearchModal";
import { EmailVerifyBanner } from "@/components/layout/EmailVerifyBanner";
import { resolveMobileNavLabel, resolveNavLabel } from "@/lib/i18n/nav-labels";
import type { Messages } from "@/lib/i18n/types";
import { localizeAutoNotification } from "@/lib/i18n/auto-content";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/lib/auth/session";
import { HEARTBEAT_INTERVAL_MS } from "@/lib/auth/presence";
import {
  DEFAULT_SITE_SETTINGS,
  pickShellSiteSettings,
  type ShellSiteSettings,
  type SiteSettings,
} from "@/lib/settings/defaults";
import { getVersionLabel } from "@/lib/version";
import { Megaphone, Wrench } from "lucide-react";

interface NavItem {
  href: string;
  labelKey?:
    | "navDashboardLabel"
    | "navScheduleLabel"
    | "navClassroomsLabel"
    | "navExercisesLabel"
    | "navGradingLabel"
    | "navIeltsLabel"
    | "navVocabLabel"
    | "navMaterialsLabel"
    | "navAdminLabel";
  i18nKey: keyof Messages["nav"];
  icon: typeof LayoutDashboard;
  roles: ReadonlyArray<SessionUser["role"]>;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", labelKey: "navDashboardLabel", i18nKey: "dashboard", icon: LayoutDashboard, roles: ["ADMIN", "TEACHER", "STUDENT"] },
  { href: "/schedule", labelKey: "navScheduleLabel", i18nKey: "schedule", icon: Calendar, roles: ["ADMIN", "TEACHER", "STUDENT"] },
  { href: "/classrooms", labelKey: "navClassroomsLabel", i18nKey: "classrooms", icon: Users, roles: ["ADMIN", "TEACHER", "STUDENT"] },
  { href: "/exercises", labelKey: "navExercisesLabel", i18nKey: "exercises", icon: BookOpen, roles: ["ADMIN", "TEACHER", "STUDENT"] },
  { href: "/grading", labelKey: "navGradingLabel", i18nKey: "grading", icon: ClipboardCheck, roles: ["ADMIN", "TEACHER"] },
  { href: "/ielts", labelKey: "navIeltsLabel", i18nKey: "ielts", icon: Award, roles: ["ADMIN", "TEACHER", "STUDENT"] },
  { href: "/vocab", labelKey: "navVocabLabel", i18nKey: "vocab", icon: Layers, roles: ["ADMIN", "TEACHER", "STUDENT"] },
  { href: "/materials", labelKey: "navMaterialsLabel", i18nKey: "materials", icon: FolderOpen, roles: ["ADMIN", "TEACHER", "STUDENT"] },
  { href: "/admin", labelKey: "navAdminLabel", i18nKey: "admin", icon: Shield, roles: ["ADMIN"] },
];

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  href: string;
  readAt: string | null;
}

const DEFAULT_SHELL_SETTINGS = pickShellSiteSettings(DEFAULT_SITE_SETTINGS);
const HEARTBEAT_VISIBILITY_COOLDOWN_MS = 15_000;
const DRAWER_FOCUSABLE_SELECTOR =
  'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function AppShell({
  user,
  siteSettings = DEFAULT_SHELL_SETTINGS,
  hasIeltsAccess = true,
  showEmailVerifyBanner = false,
  initialUnread,
  initialNotifications,
  pendingGradingCount,
  children,
}: {
  user: SessionUser;
  siteSettings?: ShellSiteSettings;
  hasIeltsAccess?: boolean;
  showEmailVerifyBanner?: boolean;
  initialUnread: number;
  initialNotifications: NotificationItem[];
  pendingGradingCount: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, t } = useLocale();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const [notifications, setNotifications] = useState(initialNotifications);
  const lastPingAtRef = useRef(0);
  const notifSeqRef = useRef(0);
  const notifAbortRef = useRef<AbortController | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileDrawerRef = useRef<HTMLElement>(null);
  const notifTriggerRef = useRef<HTMLButtonElement>(null);
  const drawerLayerId = useId();
  const notifLayerId = useId();
  const notifPanelId = useId();

  const quickSearchSettings = useMemo<SiteSettings>(
    () => ({ ...DEFAULT_SITE_SETTINGS, ...siteSettings }),
    [siteSettings],
  );

  function cancelPendingNotificationRefresh() {
    notifSeqRef.current += 1;
    if (notifAbortRef.current) {
      notifAbortRef.current.abort();
      notifAbortRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      cancelPendingNotificationRefresh();
    };
  }, []);

  useEffect(() => {
    setUnread(initialUnread);
    setNotifications(initialNotifications);
  }, [initialUnread, initialNotifications]);

  async function refreshNotifications() {
    cancelPendingNotificationRefresh();
    const seq = notifSeqRef.current;
    const controller = new AbortController();
    notifAbortRef.current = controller;
    try {
      const res = await fetch("/api/notifications", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok || notifSeqRef.current !== seq) return;
      const data = (await res.json().catch(() => null)) as {
        unreadCount?: number;
        notifications?: NotificationItem[];
      } | null;
      if (!data || notifSeqRef.current !== seq) return;
      if (typeof data.unreadCount === "number") setUnread(data.unreadCount);
      if (Array.isArray(data.notifications)) setNotifications(data.notifications);
    } catch {
      // Non-fatal refresh failure or aborted stale request
    } finally {
      if (notifAbortRef.current === controller) {
        notifAbortRef.current = null;
      }
    }
  }

  useEffect(() => {
    const ping = () => {
      if (document.visibilityState !== "visible") return;
      lastPingAtRef.current = Date.now();
      fetch("/api/presence/heartbeat", { method: "POST", keepalive: true }).catch(() => undefined);
    };
    ping();
    const timer = window.setInterval(ping, HEARTBEAT_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastPingAtRef.current < HEARTBEAT_VISIBILITY_COOLDOWN_MS) return;
      ping();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    pushOverlayLayer(drawerLayerId);
    const previousActive = document.activeElement as HTMLElement | null;
    const triggerEl = menuTriggerRef.current;

    const focusTimer = window.requestAnimationFrame(() => {
      if (!isTopOverlayLayer(drawerLayerId)) return;
      const container = mobileDrawerRef.current;
      if (!container) return;
      const firstFocusable = Array.from(
        container.querySelectorAll<HTMLElement>(DRAWER_FOCUSABLE_SELECTOR),
      ).find((el) => el.offsetParent !== null);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        container.focus();
      }
    });

    const onKey = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(drawerLayerId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setMobileOpen(false);
        return;
      }
      if (e.key === "Tab") {
        const container = mobileDrawerRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(DRAWER_FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusables.length === 0) {
          e.preventDefault();
          container.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (active === first || !active || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !active || !container.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(focusTimer);
      window.removeEventListener("keydown", onKey);
      popOverlayLayer(drawerLayerId);
      const restoreTarget =
        triggerEl && triggerEl.isConnected ? triggerEl : previousActive;
      if (restoreTarget && restoreTarget.isConnected && typeof restoreTarget.focus === "function") {
        restoreTarget.focus();
      }
    };
  }, [mobileOpen, drawerLayerId]);

  useEffect(() => {
    if (!notifOpen) return;
    pushOverlayLayer(notifLayerId, { lockScroll: false });
    const onKey = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(notifLayerId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setNotifOpen(false);
        notifTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      popOverlayLayer(notifLayerId);
    };
  }, [notifOpen, notifLayerId]);

  const displayTagline =
    user.role === "STUDENT" && !hasIeltsAccess && /ielts/i.test(siteSettings.brandTagline)
      ? t.landing.eyebrow
      : siteSettings.brandTagline;

  const hideMobileBottomNav =
    pathname.endsWith("/submit") || pathname.endsWith("/study") || pathname === "/vocab/review";

  const visibleNav = NAV_ITEMS.filter((n) => {
    if (!n.roles.includes(user.role)) return false;
    if (n.href === "/vocab" && !siteSettings.enableVocabSection && user.role !== "ADMIN") {
      return false;
    }
    if (n.href === "/ielts" && user.role === "STUDENT" && !hasIeltsAccess) {
      return false;
    }
    return true;
  });

  const bannerToneClass =
    siteSettings.announcementTone === "warning"
      ? "border-amber-300/70 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200"
      : siteSettings.announcementTone === "success"
        ? "border-emerald-300/70 bg-emerald-50 text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-200"
        : "border-blue-300/70 bg-blue-50 text-blue-900 dark:border-blue-700/60 dark:bg-blue-950/50 dark:text-blue-200";

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch {
      setLoggingOut(false);
    }
  }

  async function handleMarkRead() {
    cancelPendingNotificationRefresh();
    try {
      const res = await fetch("/api/notifications", { method: "PATCH" });
      if (!res.ok) return;
      cancelPendingNotificationRefresh();
      setUnread(0);
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })),
      );
    } catch {
      // Preserve unread state when mark-read fails
    }
  }

  function handleNotificationClick(n: NotificationItem) {
    setNotifOpen(false);
    cancelPendingNotificationRefresh();
    if (!n.readAt) {
      const nowIso = new Date().toISOString();
      setUnread((c) => Math.max(0, c - 1));
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, readAt: nowIso } : item)),
      );
      fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: n.id }),
        keepalive: true,
      }).catch(() => undefined);
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="relative flex items-center justify-center px-12 pb-3.5 pt-5 lg:px-6">
        <Link
          href="/dashboard"
          className="flex min-w-0 max-w-full items-center justify-center"
          onClick={() => setMobileOpen(false)}
        >
          <BrandLockup
            brandName={siteSettings.brandName}
            brandTagline={displayTagline}
            logoFileId={siteSettings.logoFileId}
            size="md"
          />
        </Link>
        <button
          type="button"
          className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost absolute right-3 top-3 shrink-0 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label={t.nav.closeMenuLabel}
          title={t.nav.closeMenuLabel}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="mx-6 border-b border-vibe-border/70" />

      <nav aria-label={t.nav.primaryNavLabel} className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {visibleNav.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold transition",
                active
                  ? "vibe-nav-active"
                  : "text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink",
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {item.labelKey
                    ? resolveNavLabel(siteSettings[item.labelKey], item.i18nKey, locale)
                    : t.nav[item.i18nKey]}
                </span>
              </span>
              {item.href === "/grading" && pendingGradingCount > 0 && (
                <Badge size="small" variation="warning">
                  {pendingGradingCount}
                </Badge>
              )}
              {item.href === "/vocab" && !siteSettings.enableVocabSection && user.role === "ADMIN" && (
                <Badge size="small" variation="error">
                  {t.common.off}
                </Badge>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-vibe-border px-3 py-3.5">
        <Link
          href="/profile"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-3 rounded-lg px-3 py-1.5 transition hover:bg-vibe-muted"
        >
          <UserAvatar
            name={user.name}
            avatarFileId={user.avatarFileId}
            avatarColor={user.avatarColor}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold text-vibe-ink">{user.name}</div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-vibe-dim">
              {t.roles[user.role]}
            </div>
          </div>
        </Link>
        <div className="mt-3 flex items-center gap-2">
          <Button
            size="small"
            variation="link"
            isFullWidth
            isLoading={loggingOut}
            isDisabled={loggingOut}
            onClick={handleLogout}
          >
            <LogOut className="mr-1.5 h-3.5 w-3.5" />
            {t.common.signOut}
          </Button>
        </div>
      </div>
    </div>
  );

  const notifAriaLabel =
    unread > 0
      ? t.nav.unreadNotificationsLabel.replace("{count}", String(unread))
      : t.nav.notifications;

  return (
    <div className="min-h-screen bg-vibe-canvas text-vibe-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-vibe-primary focus:px-3.5 focus:py-2 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
      >
        {t.nav.skipToMain}
      </a>

      {/* Desktop Sidebar */}
      <aside className="vibe-shell-sidebar no-print fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-vibe-border bg-vibe-surface lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            ref={mobileDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={t.nav.primaryNavLabel}
            tabIndex={-1}
            className="vibe-shell-sidebar relative z-10 flex h-full w-64 max-w-[85vw] flex-col border-r border-vibe-border bg-vibe-surface shadow-xl focus:outline-none"
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="lg:pl-64 print:pl-0">
        <header className="vibe-shell-header no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-vibe-border bg-vibe-surface/90 px-3 backdrop-blur sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              ref={menuTriggerRef}
              type="button"
              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost shrink-0 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label={t.nav.openMenuLabel}
              title={t.nav.openMenuLabel}
              aria-expanded={mobileOpen}
            >
              <Menu className="h-3.5 w-3.5" />
            </button>
            <Link
              href="/dashboard"
              className="flex min-w-0 max-w-full items-center lg:hidden"
            >
              <BrandLockup
                brandName={siteSettings.brandName}
                logoFileId={siteSettings.logoFileId}
                size="sm"
              />
            </Link>
            <span className="hidden text-xs font-semibold uppercase tracking-wider text-vibe-dim lg:inline">
              {user.role === "TEACHER"
                ? t.roles.workspaceTeacher
                : user.role === "ADMIN"
                  ? t.roles.workspaceAdmin
                  : t.roles.workspaceStudent}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <QuickSearchButton
              role={user.role}
              hasIeltsAccess={hasIeltsAccess}
              siteSettings={quickSearchSettings}
            />
            <LocaleToggle />
            <ThemeToggle />

            <div className="relative">
              <button
                ref={notifTriggerRef}
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) void refreshNotifications();
                }}
                className="vibe-icon-btn vibe-icon-btn-sm relative"
                aria-label={notifAriaLabel}
                title={notifAriaLabel}
                aria-expanded={notifOpen}
                aria-controls={notifOpen ? notifPanelId : undefined}
                aria-haspopup="true"
              >
                <Bell className="h-3.5 w-3.5" />
                {unread > 0 && (
                  <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </button>

              {notifOpen &&
                typeof document !== "undefined" &&
                createPortal(
                  <>
                    <div
                      className="no-print fixed inset-0 z-40"
                      aria-hidden="true"
                      onClick={() => setNotifOpen(false)}
                    />
                    <div
                      id={notifPanelId}
                      role="region"
                      aria-label={t.nav.notifications}
                      className="vibe-card no-print fixed left-3 right-3 top-[4.25rem] z-40 overflow-hidden shadow-xl sm:left-auto sm:right-6 sm:w-80"
                    >
                      <div className="flex items-center justify-between border-b border-vibe-border px-4 py-3">
                        <span className="text-xs font-bold uppercase tracking-wider">{t.nav.notifications}</span>
                        {unread > 0 && (
                          <button
                            type="button"
                            onClick={handleMarkRead}
                            className="vibe-link text-xs"
                          >
                            {t.nav.markAllRead}
                          </button>
                        )}
                      </div>
                      <div className="max-h-[65vh] divide-y divide-vibe-border overflow-y-auto sm:max-h-80">
                        {notifications.length === 0 ? (
                          <div className="px-4 py-6 text-center text-xs text-vibe-dim">
                            {t.nav.allCaughtUp}
                          </div>
                        ) : (
                          notifications.map((n) => {
                            const localized = localizeAutoNotification(n, locale);
                            return (
                              <Link
                                key={n.id}
                                href={n.href}
                                onClick={() => handleNotificationClick(n)}
                                className={cn(
                                  "block px-4 py-3 transition hover:bg-vibe-muted focus-visible:outline-offset-[-2px]",
                                  !n.readAt && "bg-vibe-primary/5 dark:bg-blue-400/10",
                                )}
                              >
                                <div className="text-xs font-bold text-vibe-ink">{localized.title}</div>
                                <div className="mt-0.5 text-xs text-vibe-sub">{localized.body}</div>
                              </Link>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </>,
                  document.body,
                )}
            </div>
          </div>
        </header>

        {siteSettings.announcementBanner.trim().length > 0 && (
          <div className={cn("no-print flex items-start gap-2.5 border-b px-4 py-2 text-xs font-semibold sm:items-center sm:px-6", bannerToneClass)}>
            <Megaphone className="mt-0.5 h-3.5 w-3.5 shrink-0 sm:mt-0" />
            <span className="min-w-0 flex-1 break-words">{siteSettings.announcementBanner}</span>
          </div>
        )}

        {showEmailVerifyBanner && <EmailVerifyBanner email={user.email} />}

        {siteSettings.maintenanceMessage.trim().length > 0 && user.role !== "ADMIN" && (
          <div className="no-print flex items-start gap-2.5 border-b border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200 sm:items-center sm:px-6">
            <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0 sm:mt-0" />
            <span className="min-w-0 flex-1 break-words">{siteSettings.maintenanceMessage}</span>
          </div>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-7xl px-3 py-4 focus:outline-none sm:px-6 sm:py-6 lg:px-8"
        >
          {children}
        </main>
        <footer
          className={cn(
            "no-print mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 border-t border-vibe-border px-3 pt-4 text-[11px] text-vibe-dim sm:px-6 lg:px-8 lg:pb-4",
            hideMobileBottomNav ? "pb-4" : "pb-24",
          )}
        >
          <span>
            {siteSettings.brandName} · {displayTagline}
          </span>
          <span className="font-mono" aria-label={t.common.deployedVersionLabel}>
            {getVersionLabel()}
          </span>
        </footer>
      </div>

      {/* Sticky Mobile Bottom Navigation Bar (hidden during focused exercises/study sessions) */}
      {!hideMobileBottomNav && (
      <nav
        aria-label={t.nav.mobileNavLabel}
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-vibe-border bg-vibe-surface/95 backdrop-blur lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]">
          {(
            user.role === "STUDENT"
              ? [
                  { href: "/dashboard", label: resolveNavLabel(siteSettings.navDashboardLabel, "dashboard", locale), icon: LayoutDashboard, badge: 0 },
                  { href: "/exercises", label: resolveNavLabel(siteSettings.navExercisesLabel, "exercises", locale), icon: BookOpen, badge: 0 },
                  siteSettings.enableVocabSection
                    ? { href: "/vocab", label: resolveNavLabel(siteSettings.navVocabLabel, "vocab", locale), icon: Layers, badge: 0 }
                    : { href: "/materials", label: resolveNavLabel(siteSettings.navMaterialsLabel, "materials", locale), icon: FolderOpen, badge: 0 },
                  { href: "/schedule", label: resolveNavLabel(siteSettings.navScheduleLabel, "schedule", locale), icon: Calendar, badge: 0 },
                  { href: "/profile", label: t.profile.eyebrow, icon: UserIcon, badge: 0 },
                ]
              : [
                  { href: "/dashboard", label: resolveNavLabel(siteSettings.navDashboardLabel, "dashboard", locale), icon: LayoutDashboard, badge: 0 },
                  { href: "/classrooms", label: resolveNavLabel(siteSettings.navClassroomsLabel, "classrooms", locale), icon: Users, badge: 0 },
                  {
                    href: "/grading",
                    label: resolveMobileNavLabel(siteSettings.navGradingLabel, "grading", "gradingShort", locale),
                    icon: ClipboardCheck,
                    badge: pendingGradingCount,
                  },
                  { href: "/schedule", label: resolveNavLabel(siteSettings.navScheduleLabel, "schedule", locale), icon: Calendar, badge: 0 },
                  siteSettings.enableVocabSection || user.role === "ADMIN"
                    ? { href: "/vocab", label: resolveNavLabel(siteSettings.navVocabLabel, "vocab", locale), icon: Layers, badge: 0 }
                    : { href: "/profile", label: t.profile.eyebrow, icon: UserIcon, badge: 0 },
                ]
          ).map((tab) => {
            const active =
              pathname === tab.href ||
              (tab.href !== "/dashboard" && pathname.startsWith(`${tab.href}/`));
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-bold transition",
                  active
                    ? "text-vibe-brand"
                    : "text-vibe-sub hover:text-vibe-ink",
                )}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {tab.badge > 0 && (
                    <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-extrabold text-white">
                      {tab.badge > 99 ? "99+" : tab.badge}
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate">{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
      )}
    </div>
  );
}
