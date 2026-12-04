import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), trigger: vi.fn(), lookup: vi.fn(), quota: vi.fn(), create: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/auth", () => ({ AuthenticationError: class extends Error {}, requireAuthenticatedUser: mocks.authenticate }));
vi.mock("@/lib/brightdata/client", () => ({ triggerProfileCollection: mocks.trigger, findReusableCollection: mocks.lookup, getFreeCollectionCredits: mocks.quota }));
vi.mock("@/lib/jobs/repository", () => ({ createSocialJob: mocks.create }));
import { POST } from "./route";

describe("social scan creation API", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("rejects requests without a verified session", async () => {
    mocks.authenticate.mockRejectedValueOnce(new Error("Authentication is required."));
    const response = await POST(new Request("https://example.test/api/social", { method: "POST", body: "{}" }));
    expect(response.ok).toBe(false);
    expect(mocks.trigger).not.toHaveBeenCalled();
  });

  it("creates one owned job for multiple validated platforms", async () => {
    mocks.authenticate.mockResolvedValue({ id: "user-1" });
    mocks.lookup.mockImplementation(async (platform) => ({ snapshotId: "secret-snapshot", platform, status: "ready" }));
    mocks.create.mockResolvedValue("job-1");
    const response = await POST(new Request("https://example.test/api/social", { method: "POST", body: JSON.stringify({ inputs: [
      { platform: "instagram", profileUrl: "https://instagram.com/example" },
      { platform: "x", profileUrl: "https://x.com/example" },
    ] }) }));
    expect(response.status).toBe(202);
    expect(mocks.lookup).toHaveBeenCalledTimes(2);
    expect(mocks.trigger).not.toHaveBeenCalled();
    expect(mocks.create).toHaveBeenCalledWith("user-1", expect.any(Array));
    expect(await response.json()).toEqual({ status: "pending", jobId: "job-1" });
  });

  it("never interprets client approval as a verified free quota", async () => {
    mocks.authenticate.mockResolvedValue({ id: "user-1" });
    mocks.lookup.mockResolvedValue(undefined);
    const response = await POST(new Request("https://example.test/api/social", { method: "POST", body: JSON.stringify({ approveCollection: true, inputs: [
      { platform: "instagram", profileUrl: "https://instagram.com/example" },
      { platform: "x", profileUrl: "https://x.com/example" },
      { platform: "linkedin", profileUrl: "https://linkedin.com/in/example" },
    ] }) }));
    expect(response.status).toBe(409);
    expect((await response.json()).jobs).toHaveLength(3);
    expect(mocks.trigger).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("rejects an unrelated host before paying for extraction", async () => {
    mocks.authenticate.mockResolvedValue({ id: "user-1" });
    const response = await POST(new Request("https://example.test/api/social", { method: "POST", body: JSON.stringify({ inputs: [{ platform: "x", profileUrl: "https://evil.test/example" }] }) }));
    expect(response.status).toBe(400);
    expect(mocks.trigger).not.toHaveBeenCalled();
  });
});
