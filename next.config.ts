import type { NextConfig } from "next";
import { execSync } from "node:child_process";
import pkg from "./package.json";

function resolveGitSha(): string {
  const fromEnv = process.env.NEXT_PUBLIC_GIT_SHA || process.env.GIT_SHA;
  if (fromEnv && fromEnv.trim() && fromEnv !== "local") {
    return fromEnv.trim().slice(0, 7);
  }
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "local";
  }
}

const buildTime =
  process.env.NEXT_PUBLIC_BUILD_TIME ||
  new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_GIT_SHA: resolveGitSha(),
    NEXT_PUBLIC_BUILD_TIME: buildTime,
  },
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3"],
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: ["@aws-amplify/ui-react", "@vidstack/react"],
    // src/proxy.ts matches /api/:path*; raise the proxy request-body buffer above Next.js's
    // 10 MiB default so local /api/files/upload payloads up to the 200 MB Admin cap (+ multipart
    // boundary headroom) are never silently truncated.
    proxyClientMaxBodySize: "210mb",
    // Route Handlers (/api/files/upload, /api/files/drive-upload/*) enforce dynamic SiteSetting limits;
    // align Server Action ceiling with the 200 MB Admin Console local upload cap.
    serverActions: {
      bodySizeLimit: "200mb",
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
        ],
      },
    ];
  },
};

export default nextConfig;
