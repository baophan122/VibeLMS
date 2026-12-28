export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "0.1.0";
export const APP_GIT_SHA = process.env.NEXT_PUBLIC_GIT_SHA || "local";
export const APP_BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME || "";

export function getVersionLabel(): string {
  const parts = [`v${APP_VERSION}`];
  if (APP_GIT_SHA) parts.push(APP_GIT_SHA);
  if (APP_BUILD_TIME) parts.push(APP_BUILD_TIME);
  return parts.join(" · ");
}
