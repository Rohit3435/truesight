import "server-only";
import mammoth from "mammoth";

export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_DOCUMENTS = 8;
export const MAX_TOTAL_FILE_BYTES = 4 * 1024 * 1024;
export const SUPPORTED_DOCUMENT_EXTENSIONS = ["pdf", "docx", "xlsx", "pptx", "txt", "csv", "rtf", "odt", "ods", "odp"] as const;
export type DocumentKind = "resume" | "job-description";
export type ExtractedDocument = { fileName: string; documentKind: DocumentKind; text: string };

function extension(file: File): string {
  const match = file.name.toLowerCase().match(/\.([a-z0-9]+)$/);
  if (!match || !SUPPORTED_DOCUMENT_EXTENSIONS.includes(match[1] as typeof SUPPORTED_DOCUMENT_EXTENSIONS[number])) throw new Error(`${file.name}: unsupported format. Use PDF, DOCX, XLSX, PPTX, TXT, CSV, RTF, ODT, ODS or ODP.`);
  return match[1];
}
function validateSignature(ext: string, bytes: Uint8Array, fileName: string) {
  const header = new TextDecoder().decode(bytes.slice(0, 8));
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (ext === "pdf" && !header.startsWith("%PDF")) throw new Error(`${fileName}: invalid PDF content.`);
  if (["docx", "xlsx", "pptx", "odt", "ods", "odp"].includes(ext) && !zipped) throw new Error(`${fileName}: invalid office archive content.`);
  if (ext === "rtf" && !header.startsWith("{\\rtf")) throw new Error(`${fileName}: invalid RTF content.`);
  if (["txt", "csv", "rtf"].includes(ext) && bytes.includes(0)) throw new Error(`${fileName}: binary content is not accepted for ${ext.toUpperCase()} files.`);
}

export async function extractDocumentText(file: File): Promise<string> {
  if (file.size <= 0) throw new Error(`${file.name}: the file is empty.`);
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name}: files must be 4 MB or smaller.`);
  const ext = extension(file);
  const bytes = new Uint8Array(await file.arrayBuffer());
  validateSignature(ext, bytes, file.name);
  if (ext === "pdf") {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: Buffer.from(bytes) });
    try { return (await parser.getText()).text.trim(); } finally { await parser.destroy(); }
  }
  if (ext === "docx") return (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value.trim();
  if (ext === "txt" || ext === "csv" || ext === "rtf") {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    return ext === "rtf" ? text.replace(/\\[a-z]+\d* ?|[{}]/gi, "").replace(/\\'[0-9a-f]{2}/gi, "").trim() : text.trim();
  }
  const { OfficeParser } = await import("officeparser");
  const ast = await OfficeParser.parseOffice(Buffer.from(bytes), { fileType: ext as never, extractAttachments: false });
  return String((await ast.to("text")).value ?? "").trim();
}

export async function extractDocumentTexts(files: File[], documentKind: DocumentKind): Promise<ExtractedDocument[]> {
  if (files.length > MAX_DOCUMENTS) throw new Error(`Upload no more than ${MAX_DOCUMENTS} ${documentKind} documents.`);
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_FILE_BYTES) throw new Error("The combined upload size must be 4 MB or smaller.");
  const extracted = await Promise.all(files.map(async (file) => ({ fileName: file.name, documentKind, text: await extractDocumentText(file) })));
  const seen = new Set<string>();
  return extracted.filter((document) => { const key = document.text.replace(/\s+/g, " ").trim().toLowerCase(); if (!key || seen.has(key)) return false; seen.add(key); return true; });
}

export function combineExtractedDocuments(documents: ExtractedDocument[]): string {
  return documents.map((document) => `DOCUMENT: ${document.fileName}\n${document.text}`).join("\n\n");
}
