import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn(), claim: vi.fn(), status: vi.fn(), download: vi.fn(), analyze: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/dev-guest/config", () => ({ requireDevGuestMode: () => {}, DevGuestDisabledError: class extends Error {} }));
vi.mock("@/lib/dev-guest/store", () => ({ getGuestSocialJob: mocks.get, saveGuestSocialJob: mocks.save }));
vi.mock("@/lib/dev-guest/storage", () => ({ claimGuestJob: mocks.claim }));
vi.mock("@/lib/brightdata/client", () => ({ getCollectionStatus: mocks.status, downloadCollection: mocks.download, BrightDataError: class extends Error {} }));
vi.mock("@/lib/dev-guest/rag", () => ({ analyzeGuestSocialWithRag: mocks.analyze }));
import { POST } from "./route";
const jobId = "00000000-0000-4000-8000-000000000001", guestToken = "00000000-0000-4000-8000-000000000002";
const request = () => new Request("http://localhost:3000/api/dev/guest/social/status", { method: "POST", body: JSON.stringify({ jobId, guestToken }) });
beforeEach(() => {
  vi.clearAllMocks(); mocks.claim.mockResolvedValue(async () => {});
  const snapshots = [{ platform: "instagram", snapshotId: "cached-instagram" }, { platform: "x", snapshotId: "cached-x" }];
  mocks.get.mockResolvedValue({ id: jobId, token: guestToken, ip: "local-development", createdAt: Date.now() - 11 * 60_000, snapshot: snapshots[0], snapshots, profileUrl: "cached profiles", processing: false, status: "running" });
  mocks.download.mockImplementation(async id => [{ url: id.includes("instagram") ? "https://instagram.com/alpha" : "https://x.com/beta", profile_name: id.includes("instagram") ? "Alpha Person" : "Beta Person", biography: "Unit test evidence" }]);
  mocks.analyze.mockResolvedValue({ report: { version: 2, summaryVersion: 3 }, evidence: [] });
});
it("processes ready old collections without incorrectly applying a collection timeout", async () => {
  mocks.status.mockResolvedValue({ status: "ready" });
  expect(await (await POST(request())).json()).toMatchObject({ status: "complete", reports: [{ platforms: ["instagram"] }, { platforms: ["x"] }] });
  expect(mocks.analyze.mock.calls[0][0].every((item: { platform: string }) => item.platform === "instagram")).toBe(true);
});
it("stops waiting for an actually stalled collection and hides internal provider errors", async () => {
  mocks.status.mockResolvedValue({ status: "running" });
  const result = await (await POST(request())).json();
  expect(result).toMatchObject({ status: "failed", error: expect.stringContaining("try again") });
  expect(JSON.stringify(result)).not.toMatch(/Bright Data|snapshot|stack/);
  expect(mocks.analyze).not.toHaveBeenCalled();
});
