import { z } from "zod";
import { intelligenceFindingSchema, intelligenceReportSchema, type IntelligenceReport, type EvidenceCoverage } from "./intelligence-schema";

/** One reusable finding shape avoids an expensive nested grammar for each dashboard section. */
export const intelligenceOutputSchema = z.object({
  findings: z.array(intelligenceFindingSchema.extend({
    section: z.enum(["overview", "bullet", "insight", "presence", "positive", "verify", "cross", "conclusion"]),
    matchStatus: z.enum(["confirmed-link", "possible-match", "inconsistency", "unavailable"]).nullable(),
  })),
  limitations: z.array(z.string()),
});

export function assembleIntelligenceOutput(output: z.infer<typeof intelligenceOutputSchema>, overview: IntelligenceReport["profileOverview"], coverage: EvidenceCoverage, multiplePlatforms: boolean): IntelligenceReport {
  const section = (name: z.infer<typeof intelligenceOutputSchema>["findings"][number]["section"]) => output.findings.filter((finding) => finding.section === name).map(({ section: _section, matchStatus: _match, ...finding }) => finding);
  const only = (name: "overview" | "conclusion") => { const matches = section(name); if (matches.length !== 1) throw new Error(`The generated report must contain exactly one ${name}.`); return matches[0]; };
  return intelligenceReportSchema.parse({
    version: 2, profileOverview: overview, evidenceCoverage: coverage,
    executiveSummary: { overview: only("overview"), bullets: section("bullet") },
    keyInsights: section("insight"), publicPresenceAnalysis: section("presence"), positiveObservations: section("positive"), verificationPoints: section("verify"),
    crossPlatformConsistency: { status: multiplePlatforms ? "compared" : "single-platform", comparisons: multiplePlatforms ? output.findings.filter((finding) => finding.section === "cross").map((finding) => ({ ...finding, matchStatus: finding.matchStatus ?? "unavailable" })) : [] },
    finalConclusion: only("conclusion"), limitations: output.limitations,
  });
}
