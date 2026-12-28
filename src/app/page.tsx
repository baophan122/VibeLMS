import Link from "next/link";
import { redirect } from "next/navigation";
import {
  BookOpen,
  GraduationCap,
  Headphones,
  MessageSquareText,
  Mic,
  PenTool,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { getVersionLabel } from "@/lib/version";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/dashboard");
  }
  const [settings, { t }] = await Promise.all([getSiteSettings(), getServerMessages()]);

  return (
    <div className="min-h-screen bg-vibe-canvas text-vibe-ink">
      <header className="sticky top-0 z-30 border-b border-vibe-border bg-vibe-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            {settings.logoFileId ? (
              <img
                src={`/api/files/${settings.logoFileId}`}
                alt={settings.brandName}
                className="h-9 w-9 rounded-lg border border-vibe-border bg-white object-contain p-0.5 shadow-sm"
              />
            ) : (
              <div className="vibe-brand-bg flex h-9 w-9 items-center justify-center rounded-lg text-white shadow-sm">
                <GraduationCap className="h-5 w-5" />
              </div>
            )}
            <span className="text-lg font-extrabold tracking-tight">{settings.brandName}</span>
          </div>
          <div className="flex items-center gap-3">
            <LocaleToggle />
            <Link
              href="/login"
              className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {t.common.signIn}
            </Link>
            <Link
              href="/register"
              className="vibe-btn-primary px-4 py-2 text-sm shadow-sm"
            >
              {t.common.getStarted}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-6 pb-20 pt-16 lg:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-vibe-border bg-vibe-surface px-3.5 py-1.5 text-xs font-semibold text-[#1D4E89] dark:text-[#60A5FA]">
              <Sparkles className="h-3.5 w-3.5" />
              {t.landing.pill}
            </div>
            <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-[3.4rem] lg:leading-[1.12]">
              {t.landing.heroStart}{" "}
              <span className="text-[#1D4E89] dark:text-[#60A5FA]">{t.landing.heroHighlight}</span>{" "}
              {t.landing.heroEnd}
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-vibe-sub sm:text-lg">
              {t.landing.heroDesc}
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/login"
                className="vibe-btn-primary px-6 py-3 text-sm shadow-sm"
              >
                {t.landing.openDemo}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/register"
                className="vibe-btn-secondary px-6 py-3 text-sm"
              >
                {t.landing.createStudent}
              </Link>
            </div>
          </div>

          <div className="mt-20 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: Headphones,
                title: t.landing.listeningTitle,
                color: "#1D4E89",
                desc: t.landing.listeningDesc,
              },
              {
                icon: BookOpen,
                title: t.landing.readingTitle,
                color: "#0E7490",
                desc: t.landing.readingDesc,
              },
              {
                icon: PenTool,
                title: t.landing.writingTitle,
                color: "#7C3AED",
                desc: t.landing.writingDesc,
              },
              {
                icon: Mic,
                title: t.landing.speakingTitle,
                color: "#059669",
                desc: t.landing.speakingDesc,
              },
            ].map((item) => (
              <div key={item.title} className="vibe-card p-6 transition hover:shadow-md">
                <div
                  className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg text-white"
                  style={{ backgroundColor: item.color }}
                >
                  <item.icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-vibe-sub">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="vibe-card mt-12 grid gap-8 p-8 lg:grid-cols-2 lg:items-center">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0E7490]">
                <MessageSquareText className="h-4 w-4" />
                {t.landing.feedbackEyebrow}
              </div>
              <h2 className="text-2xl font-bold tracking-tight">
                {t.landing.feedbackTitle}
              </h2>
              <ul className="mt-5 space-y-3 text-sm text-vibe-sub">
                {[
                  "Highlight exact phrases and tag Grammar, Lexical, Coherence, Task Response, Spelling, or Praise.",
                  "Pin timestamped Pronunciation & Fluency notes directly on student Speaking recordings.",
                  "Score official 4-criterion IELTS rubrics with live 2:1 Writing weighting and half-band rounding.",
                  "Audit every edit with immutable Grade Revision history and instant TRF-style student reports.",
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-vibe-border bg-vibe-muted p-6">
              <div className="flex items-center justify-between border-b border-vibe-border pb-3">
                <span className="text-xs font-bold uppercase tracking-wide text-vibe-sub">
                  {t.landing.sampleReport}
                </span>
                <span className="vibe-brand-bg rounded-full px-3 py-1 font-mono text-xs font-bold">
                  {t.landing.overall} 7.0
                </span>
              </div>
              <div className="mt-5 grid grid-cols-4 gap-3 text-center">
                {[
                  { label: "Listening", score: "7.5" },
                  { label: "Reading", score: "7.0" },
                  { label: "Writing", score: "7.0" },
                  { label: "Speaking", score: "7.0" },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="rounded-lg border border-vibe-border bg-vibe-surface px-2 py-3"
                  >
                    <div className="font-mono text-xl font-bold text-[#1D4E89] dark:text-[#60A5FA]">
                      {s.score}
                    </div>
                    <div className="mt-1 text-[11px] font-semibold text-vibe-sub">{s.label}</div>
                  </div>
                ))}
              </div>
              <div className="mt-5 flex items-center gap-2 rounded-lg border border-vibe-border bg-vibe-surface p-3 text-xs text-vibe-sub">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#059669]" />
                <span>{t.landing.localFirstNote}</span>
              </div>
            </div>
          </div>
        </section>
      </main>
      <footer className="border-t border-vibe-border py-5 text-center font-mono text-[11px] text-vibe-dim">
        {settings.brandName} · {getVersionLabel()}
      </footer>
    </div>
  );
}
