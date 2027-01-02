import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { requireRolePage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerMessages();
  return { title: t.admin.tuitionTitle };
}

export default async function AdminTuitionPage() {
  await requireRolePage(["ADMIN"]);
  const { t } = await getServerMessages();

  return (
    <div className="space-y-6">
      <Link
        href="/admin"
        className="vibe-btn-ghost vibe-btn-sm"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {t.admin.backToAdmin}
      </Link>

      <PageHeader
        eyebrow={t.admin.eyebrow}
        title={t.admin.tuitionTitle}
        subtitle={t.admin.tuitionSubtitle}
        actions={
          <a
            href="/api/admin/tuition-tool"
            target="_blank"
            rel="noopener noreferrer"
            className="vibe-btn-secondary"
          >
            <ExternalLink className="h-4 w-4" /> {t.admin.openNewTab}
          </a>
        }
      />

      <div className="overflow-hidden rounded-2xl border border-vibe-border bg-vibe-surface shadow-sm">
        <iframe
          src="/api/admin/tuition-tool"
          title={t.admin.tuitionTitle}
          className="block h-[calc(100dvh-13rem)] min-h-[760px] w-full border-0"
        />
      </div>
    </div>
  );
}
