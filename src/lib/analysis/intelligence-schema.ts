import { z } from "zod";

export const PROFILE_SUMMARY_VERSION = 3;

export const confidenceSchema = z.enum(["high", "medium", "low", "insufficient"]);
export const intelligenceFindingSchema = z.object({
  title: z.string().min(1), explanation: z.string().min(1),
  evidenceIds: z.array(z.string()), confidence: confidenceSchema,
  evidenceStatus: z.enum(["supported", "unverified", "inconsistent", "insufficient"]).default("supported"),
  uncertainty: z.string().nullable(),
  support: z.array(z.object({ evidenceId: z.string(), quote: z.string().min(1), explanation: z.string().min(1) })),
});
const profileSchema = z.object({
  platform: z.enum(["instagram", "linkedin", "x"]), sourceUrl: z.string(),
  name: z.string().nullable(), username: z.string().nullable(), photoUrl: z.string().nullable(), biography: z.string().nullable(),
  followers: z.number().nullable(), following: z.number().nullable(), totalPosts: z.number().nullable(),
  isPrivate: z.boolean().nullable(), isVerified: z.boolean().nullable(),
});
export const intelligenceReportSchema = z.object({
  version: z.literal(2),
  summaryVersion: z.number().int().optional(),
  profileOverview: z.object({ profiles: z.array(profileSchema), analyzedAt: z.string(), publicItemsAnalyzed: z.number() }),
  executiveSummary: z.object({ overview: intelligenceFindingSchema, bullets: z.array(intelligenceFindingSchema).max(8) }),
  keyInsights: z.array(intelligenceFindingSchema).max(6),
  publicPresenceAnalysis: z.array(intelligenceFindingSchema).max(8),
  positiveObservations: z.array(intelligenceFindingSchema).max(5),
  verificationPoints: z.array(intelligenceFindingSchema).max(5),
  crossPlatformConsistency: z.object({ status: z.enum(["single-platform", "compared"]), comparisons: z.array(intelligenceFindingSchema.extend({ matchStatus: z.enum(["confirmed-link", "possible-match", "inconsistency", "unavailable"]) })) }),
  finalConclusion: intelligenceFindingSchema,
  evidenceCoverage: z.object({ collectedItems: z.number(), uniqueItems: z.number(), indexedItems: z.number(), retrievedItems: z.number(), suppliedCharacters: z.number(), indexedChunks: z.number(), retrievedChunks: z.number(), categories: z.array(z.object({ category: z.string(), question: z.string(), evidenceIds: z.array(z.string()) })) }),
  limitations: z.array(z.string()),
});
export type IntelligenceReport = z.infer<typeof intelligenceReportSchema>;
export type IntelligenceFinding = z.infer<typeof intelligenceFindingSchema>;
export type EvidenceCoverage = IntelligenceReport["evidenceCoverage"];

/** Stable paths let the independent evidence audit address each conclusion. */
export function reportFindings(report: IntelligenceReport): Array<{ path: string; finding: IntelligenceFinding }> {
  return [
    { path: "executiveSummary.overview", finding: report.executiveSummary.overview },
    ...report.executiveSummary.bullets.map((finding, index) => ({ path: `executiveSummary.bullets.${index}`, finding })),
    ...(["keyInsights", "publicPresenceAnalysis", "positiveObservations", "verificationPoints"] as const).flatMap((key) => report[key].map((finding, index) => ({ path: `${key}.${index}`, finding }))),
    ...report.crossPlatformConsistency.comparisons.map((finding, index) => ({ path: `crossPlatformConsistency.comparisons.${index}`, finding })),
    { path: "finalConclusion", finding: report.finalConclusion },
  ];
}
