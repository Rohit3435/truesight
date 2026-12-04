import type { Evidence, ProfileMetadata, SocialPlatform } from "@/types/analysis";
import { profileHandle } from "@/lib/analysis/identity";

const string = (...values: unknown[]) => values.find((value): value is string => typeof value === "string" && value.trim().length > 0);
const numeric = (...values: unknown[]) => values.find((value): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0);
const bool = (...values: unknown[]) => values.find((value): value is boolean => typeof value === "boolean");
function https(value: string | undefined) { try { return value && new URL(value).protocol === "https:" ? value : undefined; } catch { return undefined; } }
function publicLinks(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(publicLinks);
  if (value && typeof value === "object") return publicLinks((value as { url?: unknown }).url);
  try { return typeof value === "string" && ["https:", "http:"].includes(new URL(value).protocol) ? [value] : []; } catch { return []; }
}

/** Provider originals stay intact; cleaning happens later on a separate analytical field. */
export function normalizeBrightDataRows(platform: SocialPlatform, rows: unknown[], parent?: { profileUrl: string; collectedAt?: string }): Evidence[] {
  return rows.flatMap((row): Evidence[] => {
    if (!row || typeof row !== "object" || Array.isArray(row)) return [];
    const value = row as Record<string, unknown>;
    if (value.error || value.error_code) return [];
    const sourceUrl = https(string(value.url, value.post_url, value.profile_url));
    const isProfile = !parent && Boolean(value.biography || value.bio || value.about || value.profile_name || value.full_name || (value.name && sourceUrl && profileHandle(platform, sourceUrl)) || value.account || value.experience || value.education || value.headline);
    const metadata: ProfileMetadata = {
      name: string(value.profile_name, value.full_name, value.name), username: string(value.account, value.username) ?? (sourceUrl ? profileHandle(platform, sourceUrl) || undefined : undefined),
      photoUrl: https(string(value.profile_image_link, value.profile_picture, value.avatar)),
      biography: string(value.biography, value.bio, value.headline, value.about),
      followers: numeric(value.followers, value.followers_count), following: numeric(value.following, value.following_count),
      totalPosts: numeric(value.posts_count, value.tweets_count), isPrivate: bool(value.is_private), isVerified: bool(value.is_verified, value.verified),
      externalUrls: [...new Set([value.external_url, value.external_urls, value.external_link, value.website, value.bio_links].flatMap(publicLinks))],
    };
    const profileFields = isProfile ? Object.entries(value).filter(([key]) => ["profile_name", "full_name", "account", "username", "biography", "bio", "headline", "about", "experience", "education", "skills", "projects", "certifications", "followers", "following", "posts_count", "is_verified", "is_private", "external_urls", "external_url", "timestamp"].includes(key)).map(([key, field]) => `${key}: ${typeof field === "string" ? field : JSON.stringify(field)}`).join("\n") : "";
    const text = profileFields || string(value.text, value.caption, value.description, value.post_text, value.content);
    const publishedAt = string(value.date, value.datetime, value.published_at);
    const collectedAt = string(value.timestamp) ?? parent?.collectedAt;
    const evidence: Evidence[] = text && sourceUrl ? [{
      platform, sourceUrl, text, publishedAt,
      ...(isProfile || parent ? { evidenceType: isProfile ? "profile" as const : "post" as const, profileUrl: parent?.profileUrl ?? sourceUrl, collectedAt, ...(isProfile ? { metadata } : {}), contentType: string(value.content_type) } : {}),
    }] : [];
    for (const key of ["posts", "activity", "tweets"]) {
      if (Array.isArray(value[key])) evidence.push(...normalizeBrightDataRows(platform, value[key], { profileUrl: parent?.profileUrl ?? sourceUrl ?? "", collectedAt }));
    }
    return evidence;
  });
}
