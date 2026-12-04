import "server-only";

/** Explicit opt-in for disposable, local-only guest analysis requests. */
export function isDevGuestModeEnabled(): boolean {
  return process.env.NODE_ENV === "development" && process.env.ENABLE_DEV_GUEST_MODE === "true";
}

/** Repeated manual tests are exempt only on an opted-in loopback dev server. */
export function isLocalDevGuestRequest(requestUrl?: string): boolean {
  if (!isDevGuestModeEnabled() || !requestUrl) return false;
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(requestUrl).hostname.toLowerCase());
  } catch { return false; }
}

export class DevGuestDisabledError extends Error {
  constructor() {
    super("Development guest mode is not enabled.");
    this.name = "DevGuestDisabledError";
  }
}

export function requireDevGuestMode(requestUrl?: string): void {
  if (!isDevGuestModeEnabled() || (requestUrl !== undefined && !isLocalDevGuestRequest(requestUrl))) throw new DevGuestDisabledError();
}
