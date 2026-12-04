import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/auth", () => ({ AuthenticationError: class extends Error {}, requireAuthenticatedUser: mocks.authenticate }));
vi.mock("@/lib/rag/supabase", () => ({ getSupabaseAdmin: () => ({ from: mocks.from }) }));
import { DELETE, GET } from "./route";

describe("owned scan history API", () => {
  beforeEach(() => vi.clearAllMocks());

  it("does not query history when authentication fails", async () => {
    mocks.authenticate.mockRejectedValue(new Error("Authentication is required."));
    expect((await GET(new Request("https://example.test/api/scans"))).status).not.toBe(200);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("lists only the verified user's records", async () => {
    mocks.authenticate.mockResolvedValue({ id: "user-1" });
    const eq = vi.fn().mockReturnValue({ order: async () => ({ data: [{ id: "job-1" }], error: null }) });
    mocks.from.mockReturnValue({ select: () => ({ eq }) });
    const response = await GET(new Request("https://example.test/api/scans"));
    expect(response.status).toBe(200);
    expect(eq).toHaveBeenCalledWith("user_id", "user-1");
  });

  it("deletes only a row owned by the verified user", async () => {
    mocks.authenticate.mockResolvedValue({ id: "user-1" });
    const ownerEq = vi.fn().mockResolvedValue({ error: null });
    const idEq = vi.fn().mockReturnValue({ eq: ownerEq });
    mocks.from.mockReturnValue({ delete: () => ({ eq: idEq }) });
    const response = await DELETE(new Request("https://example.test/api/scans", { method: "DELETE", body: JSON.stringify({ id: "job-1" }) }));
    expect(response.status).toBe(200);
    expect(idEq).toHaveBeenCalledWith("id", "job-1");
    expect(ownerEq).toHaveBeenCalledWith("user_id", "user-1");
  });
});
