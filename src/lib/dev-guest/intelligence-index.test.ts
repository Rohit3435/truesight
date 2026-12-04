import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ objects: new Map<string, unknown>(), store: vi.fn(), search: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./storage", () => ({ readGuestObject: async (path: string) => mocks.objects.get(path), writeGuestObject: async (path: string, value: unknown) => { mocks.objects.set(path, value); } }));
vi.mock("@/lib/rag/guest-retrieval", () => ({ storeGuestChunks: mocks.store, retrieveGuestChunks: mocks.search }));
import { guestIntelligenceIndex } from "./intelligence-index";
const chunk = { evidenceId: "E-source", content: "Original public evidence", sourceUrl: "https://instagram.com/p/example", platform: "instagram" as const, chunkIndex: 0 };
describe("guest SQL retrieval isolation", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.objects.clear(); });
  it("stores source text with the job namespace and no embedding", async () => {
    await guestIntelligenceIndex("job-a").store([chunk]);
    expect(mocks.store).toHaveBeenCalledWith("job-a", [expect.objectContaining({ document_id: "E-source", content: chunk.content })]);
    expect(JSON.stringify(mocks.store.mock.calls)).not.toContain("vector");
  });
  it("scopes searches and checkpoints to the individual identity group", async () => {
    const first = guestIntelligenceIndex("job-a");
    await first.checkpoint!.save("draft", { private: true });
    expect(await guestIntelligenceIndex("job-b").checkpoint!.load("draft")).toBeUndefined();
    mocks.search.mockResolvedValue([{ documentId: "E-source", content: chunk.content }]);
    await expect(first.search("projects", 6)).resolves.toEqual([{ evidenceId: "E-source", content: chunk.content }]);
    expect(mocks.search).toHaveBeenCalledWith("job-a", "projects", "social", 6);
  });
});
