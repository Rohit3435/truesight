import { z } from "zod";
export const socialInputSchema = z.object({
  platform: z.enum(["instagram", "linkedin", "x"]),
  profileUrl: z.string().url(),
});

/** Only public profile hosts are accepted before a paid scraping request is sent. */
export function isSupportedProfileUrl(platform: string, rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    const parts = url.pathname.split("/").filter(Boolean);
    return (platform === "instagram" && host === "instagram.com" && parts.length === 1) ||
      (platform === "linkedin" && host === "linkedin.com" && parts[0] === "in" && parts.length === 2) ||
      (platform === "x" && (host === "x.com" || host === "twitter.com") && parts.length === 1);
  } catch { return false; }
}

export function parseSocialInputs(raw: unknown) {
  const inputs = z.array(socialInputSchema).min(1).max(3).parse(raw).map((input) => {
    if (!isSupportedProfileUrl(input.platform, input.profileUrl)) throw new Error(`Invalid ${input.platform} public profile URL.`);
    const url = new URL(input.profileUrl);
    url.hostname = input.platform === "x" ? "x.com" : input.platform === "linkedin" ? "www.linkedin.com" : "www.instagram.com";
    url.search = ""; url.hash = ""; url.pathname = url.pathname.replace(/\/+$/, "").toLowerCase() + "/";
    return { ...input, profileUrl: url.toString() };
  });
  if (new Set(inputs.map(input => input.platform)).size !== inputs.length) throw new Error("Provide only one profile URL per platform.");
  return inputs.sort((a, b) => a.platform.localeCompare(b.platform));
}
