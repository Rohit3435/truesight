/** Splits at paragraphs/sentences where possible, with a little shared context. */
export function chunkText(text: string, chunkSize = 900, overlap = 100): string[] {
  if (chunkSize <= 0 || overlap < 0 || overlap >= chunkSize) throw new Error("Chunk overlap must be smaller than a positive chunk size.");
  const paragraphs = text.replace(/\r/g, "").split(/\n\s*\n|(?<=[.!?])\s+(?=[A-Z])/)
    .map((part) => part.replace(/\s+/g, " ").trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const paragraph of paragraphs) {
    for (let offset = 0; offset < paragraph.length; offset += chunkSize - overlap) {
      const piece = paragraph.slice(offset, offset + chunkSize);
      if (current && current.length + piece.length + 1 > chunkSize) {
        chunks.push(current);
        current = `${current.slice(-overlap)} ${piece}`.trim();
      } else current = `${current} ${piece}`.trim();
      if (offset + chunkSize >= paragraph.length) break;
    }
  }
  if (current) chunks.push(current);
  return [...new Set(chunks.filter((chunk) => chunk.length >= 10))];
}
