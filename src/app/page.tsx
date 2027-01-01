import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BookOpen, GraduationCap, Layers, Users } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { needsInitialSetup } from "@/lib/auth/setup";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { getVersionLabel } from "@/lib/version";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/dashboard");
  }

  const [setupNeeded, settings, { t }] = await Promise.all([
    needsInitialSetup(),
    getSiteSettings(),
    getServerMessages(),
  ]);

  return (
    <div className="flex min-h-screen flex-col bg-vibe-canvas text-vibe-ink">
      <header className="border-b border-vibe-border bg-vibe-surface/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3.5 sm:px-6 sm:py-4">
          <Link href="/" className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            {settings.logoFileId ? (
              <img
                src={`/api/files/${settings.logoFileId}`}
                alt={settings.brandName}
                className="h-8 w-8 shrink-0 rounded-lg border border-vibe-border bg-white object-contain p-0.5"
              />
            ) : (
              <div className="vibe-brand-bg flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white">
                <GraduationCap className="h-4.5 w-4.5" />
              </div>
            )}
            <span className="truncate text-base font-bold tracking-tight">{settings.brandName}</span>
          </Link>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <LocaleToggle />
            <ThemeToggle />
            {setupNeeded ? (
              <Link href="/setup" className="vibe-btn-primary hidden px-4 py-2 text-sm sm:inline-flex">
                {t.landing.setupCta}
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className={
                    settings.allowSelfRegistration
                      ? "hidden rounded-lg px-3.5 py-2 text-sm font-semibold text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink sm:inline-flex"
                      : "rounded-lg px-3 py-2 text-xs font-semibold text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink sm:px-3.5 sm:text-sm"
                  }
                >
                  {t.common.signIn}
                </Link>
                {settings.allowSelfRegistration && (
                  <Link href="/register" className="vibe-btn-primary px-3 py-2 text-xs sm:px-4 sm:text-sm">
                    {t.common.getStarted}
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-12 sm:px-6 sm:py-24">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#1D4E89] dark:text-[#60A5FA]">
            {t.landing.eyebrow}
          </p>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-5xl sm:leading-[1.12]">
            {t.landing.title}
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-vibe-sub">
            {setupNeeded ? t.landing.setupNote : t.landing.subtitle}
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            {setupNeeded ? (
              <Link href="/setup" className="vibe-btn-primary px-6 py-3 text-sm">
                {t.landing.setupCta}
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link href="/login" className="vibe-btn-primary px-6 py-3 text-sm">
                  {t.common.signIn}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                {settings.allowSelfRegistration && (
                  <Link href="/register" className="vibe-btn-secondary px-6 py-3 text-sm">
                    {t.landing.createStudent}
                  </Link>
                )}
              </>
            )}
          </div>
        </div>

        <div className="mt-14 grid gap-6 border-t border-vibe-border pt-10 sm:mt-20 sm:grid-cols-3 sm:gap-8 sm:pt-12">
          {[
            {
              icon: Users,
              title: t.landing.classroomsTitle,
              desc: t.landing.classroomsDesc,
            },
            {
              icon: BookOpen,
              title: t.landing.exercisesTitle,
              desc: t.landing.exercisesDesc,
            },
            {
              icon: Layers,
              title: t.landing.vocabTitle,
              desc: t.landing.vocabDesc,
            },
          ].map((item) => (
            <div key={item.title} className="space-y-2">
              <item.icon className="h-5 w-5 text-[#1D4E89] dark:text-[#60A5FA]" />
              <h2 className="text-sm font-bold text-vibe-ink">{item.title}</h2>
              <p className="text-sm leading-relaxed text-vibe-sub">{item.desc}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="border-t border-vibe-border py-5 text-center font-mono text-[11px] text-vibe-dim">
        {settings.brandName} · {getVersionLabel()}
      </footer>
    </div>
  );
}
