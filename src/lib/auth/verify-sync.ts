const CHANNEL_NAME = "vibelms-email-verified";
const STORAGE_KEY = "vibelms-email-verified";

export interface EmailVerifiedEvent {
  email: string | null;
  at: number;
}

export function normalizeVerifyEmail(email?: string | null): string | null {
  const trimmed = email?.trim().toLowerCase() ?? "";
  return trimmed || null;
}

export function doesVerifiedEmailMatch(
  expectedEmail: string | null | undefined,
  verifiedEmail: string | null | undefined,
): boolean {
  const exp = normalizeVerifyEmail(expectedEmail);
  const ver = normalizeVerifyEmail(verifiedEmail);
  if (!exp || !ver) return true;
  return exp === ver;
}

/**
 * Notifies other open tabs/windows on the same origin that email verification completed.
 */
export function broadcastEmailVerified(email?: string | null): void {
  if (typeof window === "undefined") return;
  const payload: EmailVerifiedEvent = {
    email: normalizeVerifyEmail(email),
    at: Date.now(),
  };

  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel errors in restricted contexts
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Listens for email verification broadcasts from sibling tabs/windows.
 */
export function subscribeEmailVerified(
  onVerified: (event: EmailVerifiedEvent) => void,
): () => void {
  if (typeof window === "undefined") return () => {};

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (ev: MessageEvent) => {
        const data = ev.data as Partial<EmailVerifiedEvent> | null;
        onVerified({
          email: normalizeVerifyEmail(data?.email),
          at: typeof data?.at === "number" ? data.at : Date.now(),
        });
      };
    }
  } catch {
    channel = null;
  }

  const onStorage = (ev: StorageEvent) => {
    if (ev.key !== STORAGE_KEY || !ev.newValue) return;
    try {
      const parsed = JSON.parse(ev.newValue) as Partial<EmailVerifiedEvent>;
      onVerified({
        email: normalizeVerifyEmail(parsed?.email),
        at: typeof parsed?.at === "number" ? parsed.at : Date.now(),
      });
    } catch {
      onVerified({ email: null, at: Date.now() });
    }
  };

  window.addEventListener("storage", onStorage);

  return () => {
    window.removeEventListener("storage", onStorage);
    try {
      channel?.close();
    } catch {
      // Ignore
    }
  };
}
