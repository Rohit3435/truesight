import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), owned: vi.fn(), update: vi.fn(), claim: vi.fn(), status: vi.fn(), download: vi.fn(), normalize: vi.fn(), report: vi.fn(), index: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/auth", () => ({ AuthenticationError: class extends Error {}, requireAuthenticatedUser: mocks.authenticate }));
vi.mock("@/lib/jobs/repository", () => ({ getOwnedJob: mocks.owned, updateOwnedJob: mocks.update, claimAnalysis: mocks.claim }));
vi.mock("@/lib/brightdata/client", () => ({ BrightDataError: class extends Error {}, getCollectionStatus: mocks.status, downloadCollection: mocks.download }));
vi.mock("@/lib/brightdata/normalize", () => ({ normalizeBrightDataRows: mocks.normalize }));
vi.mock("@/lib/rag/intelligence-flow", () => ({ analyzeIntelligence: mocks.report }));
vi.mock("@/lib/rag/intelligence-index", () => ({ authenticatedIntelligenceIndex: mocks.index }));
import { POST } from "./route";
const jobId = "00000000-0000-4000-8000-000000000001";
const snapshots = [{ platform: "x", snapshotId: "private-1" }, { platform: "instagram", snapshotId: "private-2" }];
const request = () => new Request("https://example.test/api/social/status", { method: "POST", headers: { Authorization: "Bearer jwt" }, body: JSON.stringify({ jobId }) });
describe("owned automatic grouped polling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authenticate.mockResolvedValue({ id: "user-1" }); mocks.claim.mockResolvedValue(true);
    mocks.owned.mockResolvedValue({ status: "running", created_at: new Date().toISOString(), provider_snapshots: snapshots });
    mocks.report.mockResolvedValue({ report: { version: 2, summaryVersion: 3 }, evidence: [] });
  });
  it("does not contact collection providers for an unowned job", async () => {
    mocks.owned.mockRejectedValue(new Error("Scan job was not found."));
    expect((await POST(request())).ok).toBe(false);
    expect(mocks.status).not.toHaveBeenCalled();
  });
  it("does not duplicate work while a poll owns the lease", async () => {
    mocks.claim.mockResolvedValue(false);
    expect(await (await POST(request())).json()).toMatchObject({ status: "pending" });
    expect(mocks.download).not.toHaveBeenCalled();
  });
  it("completes a genuine partial report without exposing provider identifiers", async () => {
    mocks.status.mockResolvedValueOnce({ status: "ready" }).mockResolvedValueOnce({ status: "failed" });
    mocks.download.mockResolvedValue([]);
    mocks.normalize.mockReturnValue([{ platform: "x", text: "Public project", sourceUrl: "https://x.com/example" }]);
    const data = await (await POST(request())).json();
    expect(data).toMatchObject({ status: "complete", partial: true, reports: [{ platforms: ["x"] }] });
    expect(JSON.stringify(data)).not.toContain("private-");
  });
  it("automatically advances a conflicting group without an identity-review interruption", async () => {
    mocks.status.mockResolvedValue({ status: "ready" }); mocks.download.mockResolvedValue([]);
    mocks.normalize.mockImplementation(platform => [{ platform, sourceUrl: "https://" + platform + ".com/example", text: "Public project", metadata: { name: platform === "x" ? "Alpha Person" : "Beta Other", username: platform } }]);
    const data = await (await POST(request())).json();
    expect(data).toMatchObject({ status: "complete", reports: [{ platforms: ["instagram"] }, { platforms: ["x"] }] });
    expect(mocks.report.mock.calls[0][0]).toHaveLength(1);
    expect(mocks.index).toHaveBeenCalledWith("user-1", jobId, "jwt", "instagram");
  });
});
