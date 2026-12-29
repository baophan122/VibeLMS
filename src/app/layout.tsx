import type { Metadata } from "next";
import { Be_Vietnam_Pro, Newsreader, JetBrains_Mono } from "next/font/google";
import { ThemeStyle } from "@aws-amplify/ui-react/server";
import { vibeTheme } from "@/lib/theme/vibe-theme";
import { buildThemeStyleCss, getSiteSettings } from "@/lib/settings/site-settings";
import { getCurrentUser } from "@/lib/auth/session";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getServerLocale } from "@/lib/i18n/server";
import { AmplifyThemeProvider } from "@/components/providers/AmplifyThemeProvider";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans-ui",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600"],
  variable: "--font-newsreader",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, user] = await Promise.all([getSiteSettings(), getCurrentUser()]);
  const hideIelts =
    user?.role === "STUDENT" ? !(await userHasIeltsAccess(user)) : false;
  const tagline =
    hideIelts && /ielts/i.test(settings.brandTagline)
      ? "English Learning"
      : settings.brandTagline;
  return {
    title: `${settings.brandName} — ${tagline}`,
    description:
      "Manage English classrooms, assign interactive exercises and exams, share learning materials, and build vocabulary.",
    manifest: "/manifest.webmanifest",
    icons: {
      icon: settings.faviconFileId ? `/api/files/${settings.faviconFileId}` : "/icon.svg",
    },
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [settings, initialLocale] = await Promise.all([
    getSiteSettings(),
    getServerLocale(),
  ]);
  const themeCss = buildThemeStyleCss(settings);
  const modeFallback =
    settings.defaultColorMode === "dark"
      ? "'dark'"
      : settings.defaultColorMode === "light"
        ? "'light'"
        : "(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')";

  return (
    <html
      lang={initialLocale}
      className={`${beVietnamPro.variable} ${newsreader.variable} ${jetbrains.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeStyle theme={vibeTheme} />
        <style id="vibe-site-theme" dangerouslySetInnerHTML={{ __html: themeCss }} />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=localStorage.getItem('vibelms-color-mode');var m=(s==='dark'||s==='light')?s:${modeFallback};document.documentElement.setAttribute('data-amplify-color-mode',m);}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-screen antialiased">
        <AmplifyThemeProvider defaultColorMode={settings.defaultColorMode}>
          <LocaleProvider initialLocale={initialLocale}>{children}</LocaleProvider>
        </AmplifyThemeProvider>
      </body>
    </html>
  );
}
