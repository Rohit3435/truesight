export type SocialPlatform = "instagram" | "linkedin" | "x";
export interface SocialInput { platform: SocialPlatform; profileUrl: string; }
export interface ProfileMetadata {
  name?: string; username?: string; photoUrl?: string; biography?: string;
  followers?: number; following?: number; totalPosts?: number;
  isPrivate?: boolean; isVerified?: boolean;
  externalUrls?: string[];
}
export interface Evidence {
  sourceUrl: string; platform: SocialPlatform; text: string; publishedAt?: string;
  collectedAt?: string; id?: string; evidenceType?: "profile" | "post";
  contentType?: string; analyticalText?: string; topics?: string[];
  metadata?: ProfileMetadata; profileUrl?: string;
}
export interface SocialJob { snapshotId: string; platform: SocialPlatform; status: "starting" | "running" | "ready" | "failed"; }
export interface AnalysisFinding { title: string; assessment: string; confidence: "low" | "medium" | "high"; evidence: number[]; }
export interface SocialReport { summary: string; findings: AnalysisFinding[]; limitations: string[]; identityConclusion: string; }
