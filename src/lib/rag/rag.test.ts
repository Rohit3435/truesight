import { describe, expect, it, vi } from "vitest";
import { chunkText } from "./chunking";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), createClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/config/env", () => ({
  serverEnv: { supabaseUrl: "https://example.supabase.co" },
  requireServerValue: (value: string | undefined, name: string) => { if (!value) throw new Error(`${name} is not configured.`); return value; },
}));
import { retrieveChunks } from "./retrieval";

describe("retrieval-augmented generation helpers", () => {
  it("splits large text and rejects invalid overlap", () => {
    expect(chunkText("a".repeat(200), 100, 20).length).toBeGreaterThan(1);
    expect(() => chunkText("text", 100, 100)).toThrow("overlap");
  });

  it("keeps short sections together and removes empty/duplicate chunks", () => {
    expect(chunkText("Skills: TypeScript.\n\nExperience: Built apps.")).toEqual(["Skills: TypeScript. Experience: Built apps."]);
    expect(chunkText("   ")).toEqual([]);
  });

  it("fails before querying if database configuration is missing", async () => {
    await expect(retrieveChunks("jwt", "analysis-1", "query")).rejects.toThrow("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  });

  it("passes the analysis ID and user's JWT to the scoped SQL search", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-anon-key");
    mocks.rpc.mockResolvedValue({ data: [{ id: "chunk-1", content: "Skill evidence", source_url: null, platform: "resume", document_type: "resume", chunk_index: 0, similarity: 0.8 }], error: null });
    mocks.createClient.mockReturnValue({ rpc: mocks.rpc });
    const result = await retrieveChunks("verified-jwt", "analysis-1", "skills", "resume", 6);
    expect(mocks.createClient).toHaveBeenCalledWith(expect.any(String), "public-anon-key", expect.objectContaining({ global: { headers: { Authorization: "Bearer verified-jwt" } } }));
    expect(mocks.rpc).toHaveBeenCalledWith("match_analysis_chunks", expect.objectContaining({ query_text: "skills", analysis_id_input: "analysis-1", document_type_input: "resume" }));
    expect(result[0].content).toBe("Skill evidence");
    vi.unstubAllEnvs();
  });
});
