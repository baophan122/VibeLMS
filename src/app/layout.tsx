import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono } from "next/font/google";
import { ThemeStyle } from "@aws-amplify/ui-react/server";
import { vibeTheme } from "@/lib/theme/vibe-theme";
import { buildThemeStyleCss, getSiteSettings } from "@/lib/settings/site-settings";
import { getCurrentUser } from "@/lib/auth/session";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getServerMessages } from "@/lib/i18n/server";
import { AmplifyThemeProvider } from "@/components/providers/AmplifyThemeProvider";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans-ui",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const dynamic = "force-dynamic";

export async function generateViewport(): Promise<Viewport> {
  const settings = await getSiteSettings();
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    colorScheme: "light dark",
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: settings.primaryColor || "#1D4E89" },
      { media: "(prefers-color-scheme: dark)", color: "#0B1120" },
    ],
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const [settings, user, { t }] = await Promise.all([
    getSiteSettings(),
    getCurrentUser(),
    getServerMessages(),
  ]);
  const hideIelts =
    user?.role === "STUDENT" ? !(await userHasIeltsAccess(user)) : false;
  const tagline =
    hideIelts && /ielts/i.test(settings.brandTagline)
      ? t.landing.eyebrow
      : settings.brandTagline;
  return {
    title: {
      default: `${settings.brandName} — ${tagline}`,
      template: `%s | ${settings.brandName}`,
    },
    description: t.landing.subtitle,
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
  const [settings, { locale: initialLocale, t }] = await Promise.all([
    getSiteSettings(),
    getServerMessages(),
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
      data-amplify-theme="vibelms-theme"
      className={`${beVietnamPro.variable} ${jetbrains.variable}`}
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
          <LocaleProvider initialLocale={initialLocale} initialMessages={t}>
            {children}
          </LocaleProvider>
        </AmplifyThemeProvider>
      </body>
    </html>
  );
}
