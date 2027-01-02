"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge, Card, Heading, Text } from "@aws-amplify/ui-react";
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  QrCode,
  Settings,
  Users,
} from "lucide-react";
import { CopyCodePill } from "@/components/ui";
import { ClassroomQrModal } from "@/components/classrooms/ClassroomQrModal";
import { useLocale } from "@/components/providers/LocaleProvider";
import { cn } from "@/lib/utils";

export function ClassroomSubNav({
  classroom,
  isTeacher,
}: {
  classroom: {
    id: string;
    title: string;
    description: string;
    levelLabel: string;
    accentColor: string;
    joinCode: string;
    joinEnabled: boolean;
    isIeltsClass: boolean;
    isArchived?: boolean;
    teacherName: string;
    memberCount: number;
  };
  isTeacher: boolean;
}) {
  const pathname = usePathname();
  const { t } = useLocale();
  const [qrOpen, setQrOpen] = useState(false);

  const basePath = `/classrooms/${classroom.id}`;
  const isStream = pathname === basePath;

  const tabs = [
    { href: basePath, label: t.classrooms.streamAndWork, icon: null, show: true },
    { href: `${basePath}/calendar`, label: t.classrooms.calendar, icon: Calendar, show: true },
    { href: `${basePath}/students`, label: t.classrooms.studentsNav, icon: Users, show: isTeacher },
    { href: `${basePath}/analytics`, label: t.classrooms.analytics, icon: BarChart3, show: isTeacher },
    { href: `${basePath}/settings`, label: t.classrooms.settings, icon: Settings, show: isTeacher },
  ].filter((tab) => tab.show);

  return (
    <div className="mb-6">
      <Link
        href="/classrooms"
        className="mb-2.5 inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {t.nav.classrooms}
      </Link>

      <Card variation="outlined" padding="0" className="overflow-hidden">
        <div className="h-2.5 w-full" style={{ backgroundColor: classroom.accentColor }} />
        <div
          className={cn(
            "flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between",
            isStream ? "p-4 sm:p-6" : "px-4 py-3.5 sm:px-5",
          )}
        >
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <Badge size="small" variation="info">
                {classroom.levelLabel}
              </Badge>
              {classroom.isIeltsClass && (
                <Badge size="small" variation="success">
                  {t.classrooms.ieltsClassBadge}
                </Badge>
              )}
              {classroom.isArchived && (
                <Badge size="small" variation="warning">
                  {t.admin.archived}
                </Badge>
              )}
              <span className="text-xs font-semibold text-vibe-sub">
                {t.classrooms.instructorLabel}: {classroom.teacherName} · {classroom.memberCount}{" "}
                {classroom.memberCount === 1 ? t.common.studentSingular : t.common.students}
              </span>
            </div>
            <Heading
              level={isStream ? 1 : 2}
              className={cn("font-extrabold", isStream ? "text-xl sm:text-2xl" : "text-lg sm:text-xl")}
            >
              {classroom.title}
            </Heading>
            {isStream && classroom.description && (
              <Text variation="secondary" fontSize="0.88rem" marginTop="0.3rem" className="block max-w-2xl">
                {classroom.description}
              </Text>
            )}
          </div>

          {isTeacher && (
            <div className="flex max-w-full flex-wrap items-center gap-2 lg:shrink-0">
              <CopyCodePill
                code={classroom.joinCode}
                prefix={t.classrooms.joinCode}
                title={t.classrooms.copyJoinCodeTitle}
              />
              {isStream && (
                <>
                  <a
                    href={`/api/classrooms/${classroom.id}/export`}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    {t.classrooms.csvExport}
                  </a>
                  <button
                    type="button"
                    onClick={() => setQrOpen(true)}
                    className="vibe-btn-primary vibe-btn-sm"
                    title={t.classrooms.qrModalSub}
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    {t.classrooms.qrCode}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <nav
          aria-label={t.classrooms.sectionsNavLabel}
          className="flex items-center gap-1 overflow-x-auto border-t border-vibe-border bg-vibe-canvas px-3 py-2 text-sm font-semibold sm:flex-wrap sm:px-4"
        >
          {tabs.map((tab) => {
            const active = pathname === tab.href;
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 transition sm:min-h-0",
                  active
                    ? "bg-vibe-surface text-vibe-brand shadow-xs"
                    : "text-vibe-sub hover:bg-vibe-surface hover:text-vibe-ink",
                )}
              >
                {Icon && <Icon className="h-3.5 w-3.5" />}
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </Card>

      <ClassroomQrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        classroomTitle={classroom.title}
        joinCode={classroom.joinCode}
        joinEnabled={classroom.joinEnabled}
      />
    </div>
  );
}
