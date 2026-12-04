import type { Evidence, SocialPlatform } from "@/types/analysis";

export type IdentityStatus = "supported-match" | "unverified" | "mismatch";
export class IdentityVerificationError extends Error {
  constructor(readonly status: Exclude<IdentityStatus, "supported-match">, message: string) { super(message); this.name = "IdentityVerificationError"; }
}
const words = (value = "") => value.replace(/([a-z])([A-Z])/g, "$1 $2").normalize("NFKD").replace(/([A-Za-z])\p{M}+/gu, "$1").normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const clean = (value = "") => words(value).join("");
const nameWords = (value: string) => words(value).filter(word => !["mr", "mrs", "ms", "dr", "official", "verified", "real"].includes(word));
function canonical(value: string): string {
  try { const url = new URL(value); return url.hostname.replace(/^www\./, "").replace(/^twitter\.com$/, "x.com") + url.pathname.replace(/\/+$/, "").toLowerCase(); } catch { return ""; }
}
export function profileHandle(platform: SocialPlatform, value: string): string {
  try { const parts = new URL(value).pathname.split("/").filter(Boolean); return decodeURIComponent(platform === "linkedin" && parts[0] === "in" ? parts[1] ?? "" : parts.length === 1 ? parts[0] : ""); } catch { return ""; }
}
function near(left: string, right: string): boolean {
  if (left === right) return true;
  if (Math.min(left.length, right.length) < 5 || left[0] !== right[0] || Math.abs(left.length - right.length) > 1) return false;
  // One spelling edit is only a compatibility signal, never identity proof by itself.
  let row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 0; i < left.length; i++) { const next = [i + 1]; for (let j = 0; j < right.length; j++) next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (left[i] === right[j] ? 0 : 1))); row = next; }
  return row[right.length] <= 1;
}
function compatibleNames(left: string, right: string): boolean {
  const a = nameWords(left), b = nameWords(right);
  if (a.join("") === b.join("") && a.length && b.length) return true;
  if (Math.min(a.length, b.length) === 1) return a.some(word => word.length >= 5 && b.some(other => near(word, other)));
  const matched = a.filter(word => word.length > 1 && b.some(other => near(word, other))).length;
  return matched >= 2 && matched / Math.min(a.length, b.length) >= 0.66;
}
function profileSignals(items: Evidence[]) {
  // Posts mentioning someone else's profile are not ownership evidence.
  const profiles = items.filter(item => item.evidenceType === "profile" || (!item.evidenceType && item.metadata));
  const names = profiles.map(item => item.metadata?.name ?? "").filter(value => nameWords(value).length);
  const handles = new Set([...profiles.map(item => item.metadata?.username ?? ""), ...items.map(item => profileHandle(item.platform, item.profileUrl || item.sourceUrl))].map(clean).filter(Boolean));
  const text = profiles.map(item => [item.metadata?.biography, item.text].filter(Boolean).join(" ")).join(" ");
  const links = new Set([...profiles.flatMap(item => item.metadata?.externalUrls ?? []), ...(text.match(/https?:\/\/[^\s<>"\]]+/g) ?? [])].map(value => canonical(value.replace(/[),.;]+$/, ""))).filter(Boolean));
  const urls = new Set(items.map(item => canonical(item.profileUrl || item.sourceUrl)).filter(Boolean));
  const bio = new Set(profiles.flatMap(item => words(item.metadata?.biography ?? "")).filter(word => word.length >= 4 && !["with", "this", "that", "from", "your", "official", "profile", "public", "https", "www", "com"].includes(word)));
  return { names, handles, links, urls, bio };
}
const handleBase = (handle: string) => handle.replace(/^(?:real|official)/, "").replace(/(?:official|real)$/, "").replace(/\d+$/, "");
function pairStatus(left: Evidence[], right: Evidence[]): IdentityStatus {
  const a = profileSignals(left), b = profileSignals(right);
  const sameName = a.names.some(name => b.names.some(other => compatibleNames(name, other)));
  const sameHandle = [...a.handles].some(handle => handle.length >= 5 && b.handles.has(handle));
  const variantHandle = [...a.handles].some(handle => [...b.handles].some(other => handleBase(handle).length >= 6 && handleBase(handle) === handleBase(other)));
  const bioOverlap = [...a.bio].filter(word => b.bio.has(word)).length;
  const aLinksB = [...a.links].some(link => b.urls.has(link)), bLinksA = [...b.links].some(link => a.urls.has(link));
  const personalKeys = [...a.names, ...b.names, ...a.handles, ...b.handles].map(clean).filter(value => value.length >= 6);
  const sharedSite = [...a.links].some(link => b.links.has(link) && personalKeys.some(key => clean(link).includes(key)) && !/^(?:bit\.ly|t\.co|lnkd\.in|linktr\.ee|youtube\.com|youtu\.be|facebook\.com|instagram\.com|x\.com|linkedin\.com)(?:\/|$)/.test(link));
  // Different scripts and absent fields are uncertain, not affirmative conflicts.
  const comparableNames = a.names.some(name => b.names.some(other => /[a-z]/i.test(name) === /[a-z]/i.test(other)));
  const conflictingNames = a.names.length > 0 && b.names.length > 0 && comparableNames && !sameName;
  if (aLinksB && bLinksA) return "supported-match";
  if ((aLinksB || bLinksA) && (!conflictingNames || sameHandle || bioOverlap >= 2)) return "supported-match";
  // Matching URL handles establish a probable association, never verified identity.
  // A conflicting display name overrides handles unless explicit ownership links corroborate them.
  if (conflictingNames) return "mismatch";
  if (sameHandle || (variantHandle && (sameName || !a.names.length || !b.names.length || bioOverlap >= 1))) return "supported-match";
  if (sameName && sharedSite && bioOverlap >= 2) return "supported-match";
  if (conflictingNames && !sameHandle && !variantHandle && !aLinksB && !bLinksA && !(sharedSite && bioOverlap >= 2)) return "mismatch";
  return "unverified";
}
export function identityGroups(evidence: Evidence[]): SocialPlatform[][] {
  const groups: SocialPlatform[][] = [...new Set(evidence.map(item => item.platform))].sort().map(platform => [platform]);
  const status = (a: SocialPlatform, b: SocialPlatform) => pairStatus(evidence.filter(item => item.platform === a), evidence.filter(item => item.platform === b));
  let merged = true;
  while (merged) { merged = false; outer: for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
    if (groups[i].every(a => groups[j].every(b => status(a, b) !== "mismatch")) && groups[i].some(a => groups[j].some(b => status(a, b) === "supported-match"))) { groups[i].push(...groups[j]); groups.splice(j, 1); merged = true; break outer; }
  } }
  return groups;
}
/** Supported links may connect a group, but no known conflicting pair can be merged. */
export function verifyIdentityBeforeRag(evidence: Evidence[]): IdentityStatus {
  const platforms = [...new Set(evidence.map(item => item.platform))];
  let mismatch = false;
  for (let i = 0; i < platforms.length; i++) for (let j = i + 1; j < platforms.length; j++) if (pairStatus(evidence.filter(item => item.platform === platforms[i]), evidence.filter(item => item.platform === platforms[j])) === "mismatch") mismatch = true;
  if (!mismatch && identityGroups(evidence).length <= 1) return "supported-match";
  throw new IdentityVerificationError(mismatch ? "mismatch" : "unverified", mismatch ? "Identity mismatch: conflicting public profile evidence. Unrelated profiles were not combined. Choose separate reports or a supported group." : "Identity unverified: public evidence does not sufficiently establish a shared identity. View the reports together with separated evidence, or open them individually.");
}
