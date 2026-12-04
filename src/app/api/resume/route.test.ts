import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), extract: vi.fn(), analyze: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/auth", () => ({ AuthenticationError: class extends Error {}, requireAuthenticatedUser: mocks.authenticate }));
vi.mock("@/lib/documents/extract", () => ({ MAX_TOTAL_FILE_BYTES: 4 * 1024 * 1024, extractDocumentTexts: mocks.extract, combineExtractedDocuments: (documents: Array<{ text: string }>) => documents.map(item => item.text).join("\n") }));
vi.mock("@/lib/rag/resume-rag", () => ({ analyzeResumeWithRag: mocks.analyze }));
vi.mock("@/lib/jobs/repository", () => ({ createResumeJob: mocks.create, updateOwnedJob: mocks.update }));
import { POST } from "./route";

function request() {
  const form = new FormData();
  form.set("resumeFiles", new File(["resume"], "resume.pdf", { type: "application/pdf" }));
  form.set("jobText", "Job description");
  return new Request("https://example.test/api/resume", { method: "POST", headers: { Authorization: "Bearer jwt" }, body: form });
}

describe("resume API", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects unauthenticated uploads before extraction", async () => {
    mocks.authenticate.mockRejectedValue(new Error("Authentication is required."));
    expect((await POST(request())).status).not.toBe(200);
    expect(mocks.extract).not.toHaveBeenCalled();
  });

  it("persists a report under the verified user, without raw files", async () => {
    mocks.authenticate.mockResolvedValue({ id: "user-1" });
    mocks.extract.mockResolvedValueOnce([{ text: "Resume text" }]).mockResolvedValueOnce([]);
    mocks.analyze.mockResolvedValue({ matchPercentage: 50 });
    mocks.create.mockResolvedValue("job-1");
    mocks.update.mockResolvedValue(undefined);
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.create).toHaveBeenCalledWith("user-1");
    expect(mocks.analyze).toHaveBeenCalledWith("user-1", "job-1", "jwt", "Resume text", "DOCUMENT: Pasted job description\nJob description");
    expect(mocks.update).toHaveBeenCalledWith("user-1", "job-1", { status: "completed", result: { report: { matchPercentage: 50 } } });
  });
});
