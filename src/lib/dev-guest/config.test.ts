import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { isDevGuestModeEnabled } from "./config";

describe("development guest mode guard", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("enables only with the explicit development flag", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ENABLE_DEV_GUEST_MODE", "true");
    expect(isDevGuestModeEnabled()).toBe(true);
  });

  it("fails closed outside development", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_DEV_GUEST_MODE", "true");
    expect(isDevGuestModeEnabled()).toBe(false);
  });

  it("requires the exact opt-in value", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ENABLE_DEV_GUEST_MODE", "1");
    expect(isDevGuestModeEnabled()).toBe(false);
  });
});
