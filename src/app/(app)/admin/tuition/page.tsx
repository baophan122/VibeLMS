import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { TuitionSlipClient } from "@/components/admin/TuitionSlipClient";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerMessages();
  return { title: t.admin.tuitionTitle };
}

export default async function AdminTuitionPage() {
  await requireRolePage(["ADMIN"]);
  const [{ t }, students] = await Promise.all([
    getServerMessages(),
    prisma.user.findMany({
      where: { role: "STUDENT", isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        memberships: {
          where: { classroom: { isArchived: false } },
          take: 1,
          select: { classroom: { select: { title: true } } },
        },
      },
    }),
  ]);

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <Link href="/admin" className="vibe-btn-ghost vibe-btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" /> {t.admin.backToAdmin}
        </Link>

        <PageHeader
          eyebrow={t.admin.eyebrow}
          title={t.admin.tuitionTitle}
          subtitle={t.admin.tuitionSubtitle}
        />
      </div>

      <TuitionSlipClient
        students={students.map((s) => ({
          id: s.id,
          name: s.name,
          email: s.email,
          classroom: s.memberships[0]?.classroom.title ?? null,
        }))}
      />
    </div>
  );
}
