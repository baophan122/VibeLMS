const VALID_HOST_RE = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?$/i;

function firstHeaderValue(value: string | null | undefined): string {
  return (value ?? "").split(",")[0]?.trim() ?? "";
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function isSafeHost(host: string): boolean {
  if (!host || host.length > 255) return false;
  if (host.includes("/") || host.includes("@") || host.includes("\\") || /\s/.test(host)) {
    return false;
  }
  if (host.startsWith("[")) {
    // IPv6 host literal such as [::1]:3000
    return /^\[[0-9a-f:]+\](?::\d{1,5})?$/i.test(host);
  }
  return VALID_HOST_RE.test(host);
}

function isLocalHost(host: string): boolean {
  const bare = host.replace(/:\d+$/, "").toLowerCase();
  return bare === "localhost" || bare === "127.0.0.1" || bare === "[::1]";
}

export interface ResolveOriginOptions {
  /**
   * When true (e.g. password-reset or verification email links), refuses untrusted
   * non-localhost Host headers in production if neither APP_URL nor DOMAIN is set.
   */
  strict?: boolean;
}

/**
 * Resolves the canonical public origin (`https://lms.example.com`) using:
 * 1. Explicit `APP_URL` environment variable
 * 2. Configured production `DOMAIN` environment variable (`https://${DOMAIN}`)
 * 3. Validated forwarded headers (`x-forwarded-proto` + `x-forwarded-host` / `host`)
 * 4. Request URL origin (or `http://localhost:3000`)
 */
const PLACEHOLDER_DOMAIN = "lms.example.com";

function isPlaceholderOrigin(origin: string): boolean {
  const lower = origin.toLowerCase();
  return lower === `https://${PLACEHOLDER_DOMAIN}` || lower === `http://${PLACEHOLDER_DOMAIN}`;
}

export function resolveAppOrigin(
  input?: Request | Headers | string | null,
  options: ResolveOriginOptions = {},
): string {
  const domain = process.env.DOMAIN?.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const hasRealDomain = Boolean(
    domain &&
      domain.toLowerCase() !== PLACEHOLDER_DOMAIN &&
      isSafeHost(domain) &&
      !isLocalHost(domain),
  );

  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    const normalized = normalizeOrigin(appUrl);
    if (normalized && !(hasRealDomain && isPlaceholderOrigin(normalized))) {
      return normalized;
    }
  }

  if (hasRealDomain && domain) {
    return `https://${domain}`;
  }

  let headersObj: Headers | null = null;
  let fallbackUrlOrigin: string | null = null;

  if (typeof input === "string") {
    fallbackUrlOrigin = normalizeOrigin(input);
  } else if (input && typeof Headers !== "undefined" && input instanceof Headers) {
    headersObj = input;
  } else if (input && typeof input === "object" && "headers" in input) {
    headersObj = input.headers;
    if ("url" in input && typeof input.url === "string") {
      fallbackUrlOrigin = normalizeOrigin(input.url);
    }
  }

  const isProd = process.env.NODE_ENV === "production";
  if (headersObj) {
    const forwardedProto = firstHeaderValue(headersObj.get("x-forwarded-proto")).toLowerCase();
    const proto =
      forwardedProto === "https" || forwardedProto === "http"
        ? forwardedProto
        : fallbackUrlOrigin?.startsWith("https://")
          ? "https"
          : "http";
    const forwardedHost = firstHeaderValue(headersObj.get("x-forwarded-host"));
    const directHost = firstHeaderValue(headersObj.get("host"));
    const candidateHost = forwardedHost || directHost;

    if (candidateHost && isSafeHost(candidateHost)) {
      if (!options.strict || !isProd || isLocalHost(candidateHost)) {
        return `${proto}://${candidateHost}`;
      }
    }
  }

  if (fallbackUrlOrigin) {
    if (!options.strict || !isProd) {
      return fallbackUrlOrigin;
    }
    try {
      const host = new URL(fallbackUrlOrigin).host;
      if (isLocalHost(host)) return fallbackUrlOrigin;
    } catch {
      // fall through
    }
  }

  return "http://localhost:3000";
}
