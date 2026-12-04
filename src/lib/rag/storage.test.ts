import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ owned: vi.fn(), embed: vi.fn(), from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/jobs/repository", () => ({ getOwnedJob: mocks.owned }));
vi.mock("@/lib/rag/supabase", () => ({ getSupabaseAdmin: () => ({ from: mocks.from }) }));
import { ingestDocuments } from "./storage";

const document = { documentId: "resume", documentType: "resume" as const, platform: "resume" as const, sourceUrl: null, text: "Built applications with TypeScript and React." };

describe("owned full-text ingestion", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.owned.mockResolvedValue({ id: "analysis-1" }); mocks.embed.mockResolvedValue([Array(768).fill(0.1)]); });

  it("embeds and stores chunks with verified user and analysis ownership", async () => {
    const ownerFilter = vi.fn().mockResolvedValue({ error: null });
    const analysisFilter = vi.fn().mockReturnValue({ eq: ownerFilter });
    const deleteCall = vi.fn().mockReturnValue({ eq: analysisFilter });
    const insert = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockReturnValue({ delete: deleteCall, insert });
    await ingestDocuments("user-1", "analysis-1", [document]);
    expect(mocks.owned).toHaveBeenCalledWith("user-1", "analysis-1");
    expect(analysisFilter).toHaveBeenCalledWith("user_id", "user-1");
    expect(ownerFilter).toHaveBeenCalledWith("analysis_id", "analysis-1");
    expect(insert).toHaveBeenCalledWith([expect.objectContaining({ user_id: "user-1", analysis_id: "analysis-1", content: expect.any(String) })]);
  });

  it("does not write evidence when ownership is rejected", async () => {
    mocks.owned.mockRejectedValue(new Error("Scan job was not found."));
    await expect(ingestDocuments("user-2", "analysis-1", [document])).rejects.toThrow("not found");
    expect(mocks.embed).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("does not insert evidence after a database delete failure", async () => {
    const insert = vi.fn();
    mocks.from.mockReturnValue({ delete: () => ({ eq: () => ({ eq: async () => ({ error: new Error("database unavailable") }) }) }), insert });
    await expect(ingestDocuments("user-1", "analysis-1", [document])).rejects.toThrow("storage");
    expect(insert).not.toHaveBeenCalled();
  });
});
