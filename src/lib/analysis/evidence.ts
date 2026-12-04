import { createHash } from "node:crypto";
import type { Evidence } from "@/types/analysis";

export function cleanAnalyticalText(original: string): string {
  const mentions = new Set<string>();
  // Keep the words in hashtags (including Hindi) and the first attribution to each handle.
  return original.replace(/<[^>]*>/g, " ").replace(/https?:\/\/\S+/g, " ")
    .replace(/#([\p{L}\p{N}_]+)/gu, "$1")
    .replace(/@[\w.]+/g, (handle) => { if (mentions.has(handle.toLowerCase())) return ""; mentions.add(handle.toLowerCase()); return handle; })
    .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
function canonicalUrl(url: string) {
  const parsed = new URL(url); return `${parsed.hostname.replace(/^www\./, "").toLowerCase()}${parsed.pathname.replace(/\/$/, "")}`;
}
/** Originals remain immutable. Only the separate analytical representation is cleaned. */
export function prepareEvidence(items: Evidence[]): Evidence[] {
  const seen = new Set<string>();
  return items.flatMap((item) => {
    if (!item.text.trim()) return [];
    let url: string;
    try { if (new URL(item.sourceUrl).protocol !== "https:") return []; url = canonicalUrl(item.sourceUrl); } catch { return []; }
    const key = `${item.platform}:${url}:${item.evidenceType ?? "post"}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const analyticalText = cleanAnalyticalText(item.text);
    const signals = [
      /\brepost|\bretweet|^RT @/i.test(item.text) ? "repost" : null,
      /\b(ad|sponsored|discount|code|sale|buy|launch|promotion|out now)\b|#ad\b/i.test(item.text) ? "promotional signals" : null,
      /\bcollab|\bpartnership|\bpartner\b/i.test(item.text) ? "collaboration signals" : null,
      /[“”"]/.test(item.text) ? "contains quotation" : null,
    ].filter((value): value is string => Boolean(value));
    return [{ ...item, id: `E-${createHash("sha256").update(key).digest("hex").slice(0, 12)}`, analyticalText, topics: signals, contentType: item.contentType ?? (item.evidenceType === "profile" ? "Profile metadata" : "Public post; authorship unverified") }];
  });
}

/** Reject foreign evidence and fabricated quotes before any report can reach the UI. */
export function validateFindingEvidence(finding: { evidenceIds: string[]; confidence: string; support: Array<{ evidenceId: string; quote: string }> }, evidence: Evidence[]) {
  const byId = new Map(evidence.map((item) => [item.id, item]));
  if (!finding.evidenceIds.length && finding.confidence !== "insufficient") throw new Error("A conclusion is missing supporting evidence IDs.");
  const fold = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();
  for (const id of finding.evidenceIds) {
    const item = byId.get(id);
    if (!item) throw new Error("The report cited evidence outside this analysis.");
    const supports = finding.support.filter((support) => support.evidenceId === id);
    if (!supports.length || supports.some((support) => !fold(item.text).includes(fold(support.quote)))) throw new Error("A supporting quotation does not match the original evidence.");
  }
  if (finding.support.some((support) => !finding.evidenceIds.includes(support.evidenceId))) throw new Error("The report contains an unlinked supporting quotation.");
}
