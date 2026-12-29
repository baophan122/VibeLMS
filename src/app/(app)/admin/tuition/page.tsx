import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { requireRolePage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";

export default async function AdminTuitionPage() {
  await requireRolePage(["ADMIN"]);
  const { t } = await getServerMessages();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/admin"
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {t.admin.backToAdmin}
        </Link>
        <a
          href="/api/admin/tuition-tool"
          target="_blank"
          rel="noopener noreferrer"
          className="vibe-btn-secondary px-3 py-1.5 text-xs"
        >
          <ExternalLink className="h-3.5 w-3.5" /> {t.admin.openNewTab}
        </a>
      </div>

      <PageHeader
        eyebrow={t.admin.eyebrow}
        title={t.admin.tuitionTitle}
        subtitle={t.admin.tuitionSubtitle}
      />

      <div className="overflow-hidden rounded-2xl border border-vibe-border bg-white shadow-sm">
        <iframe
          src="/api/admin/tuition-tool"
          title={t.admin.tuitionTitle}
          className="block h-[calc(100dvh-13rem)] min-h-[760px] w-full border-0"
        />
      </div>
    </div>
  );
}
