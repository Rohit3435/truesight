import { beforeEach, afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const quota = vi.hoisted(() => vi.fn());
vi.mock("./client", () => ({ getFreeCollectionCredits: quota }));
const inputs = [{ platform: "instagram" as const, profileUrl: "https://www.instagram.com/example/" }];
beforeEach(() => { vi.resetModules(); quota.mockReset(); });
afterEach(() => vi.unstubAllEnvs());
it("authorizes real collection when the live free-credit check permits it", async () => {
  quota.mockResolvedValue({ is_enabled: true, left_credits: 10 });
  const { authorizeCollections } = await import("./authorization");
  await expect(authorizeCollections(inputs, {})).resolves.toBeUndefined();
});
it("surfaces a provider permission failure without authorizing any charge", async () => {
  quota.mockRejectedValue(new Error("HTTP 403: billing.read required"));
  const { authorizeCollections } = await import("./authorization");
  await expect(authorizeCollections(inputs, { approveCollection: true, maxSpendUsd: 1 })).rejects.toThrow(/HTTP 403/);
});
it("reserves free credits across concurrent submissions", async () => {
  quota.mockResolvedValue({ is_enabled: true, left_credits: 2 });
  const { authorizeCollections } = await import("./authorization");
  const results = await Promise.allSettled([authorizeCollections(inputs, {}), authorizeCollections(inputs, {})]);
  expect(results.map(result => result.status)).toEqual(["fulfilled", "rejected"]);
});
it("never enables paid fallback even with a configured price and browser approval", async () => {
  quota.mockResolvedValue({ is_enabled: false, left_credits: 0 });
  vi.stubEnv("BRIGHT_DATA_MAX_SCAN_SPEND_USD", "0.02");
  vi.stubEnv("BRIGHT_DATA_VERIFIED_PROFILE_PRICES_USD", '{"instagram":0.01}');
  vi.stubEnv("BRIGHT_DATA_PRICE_VERIFIED_UNTIL", new Date(Date.now() + 60000).toISOString());
  const { authorizeCollections } = await import("./authorization");
  await expect(authorizeCollections(inputs, { approveCollection: true, maxSpendUsd: 0.01 })).rejects.toThrow(/only when verified free credits/);
  await expect(authorizeCollections(inputs, { approveCollection: false, maxSpendUsd: 1 })).rejects.toThrow();
  await expect(authorizeCollections(inputs, { approveCollection: true, maxSpendUsd: 0.005 })).rejects.toThrow();
  vi.stubEnv("BRIGHT_DATA_PRICE_VERIFIED_UNTIL", "2000-01-01T00:00:00Z");
  await expect(authorizeCollections(inputs, { approveCollection: true, maxSpendUsd: 1 })).rejects.toThrow();
});
