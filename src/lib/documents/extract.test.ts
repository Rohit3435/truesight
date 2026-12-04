import { describe, expect, it, vi } from "vitest";

const { getText, destroy, extractRawText } = vi.hoisted(() => ({
  getText: vi.fn().mockResolvedValue({ text: "PDF resume" }),
  destroy: vi.fn().mockResolvedValue(undefined),
  extractRawText: vi.fn().mockResolvedValue({ value: "DOCX resume" }),
}));
vi.mock("server-only", () => ({}));
vi.mock("pdf-parse", () => ({ PDFParse: class { getText = getText; destroy = destroy; } }));
vi.mock("mammoth", () => ({ default: { extractRawText } }));
import { extractDocumentText } from "./extract";

describe("cloud document extraction", () => {
  it("extracts PDF text and releases parser resources", async () => {
    const file = new File(["%PDF-1.4"], "resume.pdf", { type: "application/pdf" });
    await expect(extractDocumentText(file)).resolves.toBe("PDF resume");
    expect(destroy).toHaveBeenCalled();
  });

  it("extracts DOCX text in memory", async () => {
    const file = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], "resume.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    await expect(extractDocumentText(file)).resolves.toBe("DOCX resume");
  });

  it("rejects unsupported and oversized uploads", async () => {
    await expect(extractDocumentText(new File(["text"], "resume.exe", { type: "application/octet-stream" }))).rejects.toThrow("unsupported format");
    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "large.pdf", { type: "application/pdf" });
    await expect(extractDocumentText(oversized)).rejects.toThrow("4 MB");
  });
});
