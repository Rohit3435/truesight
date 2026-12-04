import { describe, expect, it, vi } from "vitest";

const from = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/rag/supabase", () => ({ getSupabaseAdmin: () => ({ from }) }));
import { createSocialJob, getOwnedJob, updateOwnedJob } from "./repository";

describe("scan job ownership", () => {
  it("stores a new job with the verified user's ID", async () => {
    const insert = vi.fn().mockReturnValue({ select: () => ({ single: async () => ({ data: { id: "job-1" }, error: null }) }) });
    from.mockReturnValue({ insert });
    await expect(createSocialJob("user-1", [{ snapshotId: "secret" }])).resolves.toBe("job-1");
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: "user-1", job_type: "social" }));
  });

  it("filters reads by both job and user, preventing cross-user lookup", async () => {
    const secondEq = vi.fn().mockReturnValue({ single: async () => ({ data: null, error: new Error("not found") }) });
    const firstEq = vi.fn().mockReturnValue({ eq: secondEq });
    from.mockReturnValue({ select: () => ({ eq: firstEq }) });
    await expect(getOwnedJob("user-2", "job-1")).rejects.toThrow("not found");
    expect(firstEq).toHaveBeenCalledWith("id", "job-1");
    expect(secondEq).toHaveBeenCalledWith("user_id", "user-2");
  });

  it("filters updates by the owner", async () => {
    const ownerEq = vi.fn().mockResolvedValue({ error: null });
    from.mockReturnValue({ update: () => ({ eq: () => ({ eq: ownerEq }) }) });
    await updateOwnedJob("user-1", "job-1", { status: "completed" });
    expect(ownerEq).toHaveBeenCalledWith("user_id", "user-1");
  });
});
