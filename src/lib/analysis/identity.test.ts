import { describe, expect, it } from "vitest";
import { identityGroups, verifyIdentityBeforeRag } from "./identity";
import type { Evidence, SocialPlatform } from "@/types/analysis";

const profile = (platform: SocialPlatform, name: string, username: string): Evidence => ({ platform, sourceUrl: `https://${platform}.com/${username}`, profileUrl: `https://${platform}.com/${username}`, text: "Synthetic fixture: engineer building software https://example.test", metadata: { name, username } });
describe("pre-RAG identity isolation", () => {
  it("rejects conflicting identities and offers separate groups", () => {
    const evidence = [profile("instagram", "Fixture Alpha", "alpha"), profile("x", "Fixture Beta", "beta"), profile("linkedin", "Fixture Gamma", "gamma")];
    expect(() => verifyIdentityBeforeRag(evidence)).toThrow(/Identity mismatch/);
    expect(identityGroups(evidence)).toEqual([["instagram"], ["linkedin"], ["x"]]);
  });
  it("groups supported profiles while excluding an unrelated third", () => {
    const evidence = [profile("instagram", "Fixture Alpha", "alpha"), profile("x", "Fixture Alpha", "alpha"), profile("linkedin", "Fixture Beta", "beta")];
    expect(identityGroups(evidence)).toEqual([["instagram", "x"], ["linkedin"]]);
    expect(() => verifyIdentityBeforeRag(evidence)).toThrow();
    expect(verifyIdentityBeforeRag(evidence.filter(item => item.platform !== "linkedin"))).toBe("supported-match");
  });
  it("does not merge on shared words, names alone, or a shared external website", () => {
    expect(() => verifyIdentityBeforeRag([profile("instagram", "Fixture Alpha", "alpha"), profile("x", "Fixture Alpha", "different")])).toThrow(/unverified/);
  });
  it("requires evidence for every pair, even when two share a direct link", () => {
    const a = profile("instagram", "", "alpha"), b = profile("x", "", "beta"), c = profile("linkedin", "", "gamma");
    a.text += ` ${b.profileUrl}`;
    expect(verifyIdentityBeforeRag([a, b])).toBe("supported-match");
    expect(() => verifyIdentityBeforeRag([a, b, c])).toThrow(/unverified/);
  });
  it("derives missing usernames from canonical profile URLs", () => {
    const a = profile("instagram", "Salman Khan", "beingsalmankhan"), b = profile("x", "Salman Khan", "beingsalmankhan");
    delete b.metadata!.username;
    expect(verifyIdentityBeforeRag([a, b])).toBe("supported-match");
  });
  it("supports spelling and handle variants only with corroborating profile evidence", () => {
    const a = profile("instagram", "Jane A. Smith", "jane_smith"), b = profile("x", "Jane Smyth", "janesmithofficial");
    a.metadata!.biography = b.metadata!.biography = "Marine conservation researcher";
    expect(verifyIdentityBeforeRag([a, b])).toBe("supported-match");
    expect(() => verifyIdentityBeforeRag([profile("instagram", "Jane Smith", "janesmith"), profile("x", "Jane Smyth", "anotherhandle")])).toThrow(/unverified/);
  });
  it("does not discard Unicode names or treat missing fields and different scripts as conflicts", () => {
    expect(verifyIdentityBeforeRag([profile("instagram", "José García", "josegarcia"), profile("x", "Jose Garcia", "josegarcia")])).toBe("supported-match");
    expect(verifyIdentityBeforeRag([profile("instagram", "रोहित वर्मा", "rohitverma"), profile("x", "रोहित वर्मा", "rohitverma")])).toBe("supported-match");
    expect(() => verifyIdentityBeforeRag([profile("instagram", "रोहित", "hr_rohit"), profile("linkedin", "Rohit Verma", "rohitverma")])).toThrow(/unverified/);
    expect(() => verifyIdentityBeforeRag([profile("instagram", "", "unknown"), profile("x", "Another Person", "anotherperson")])).toThrow(/unverified/);
  });
  it("uses reciprocal ownership links across display-name aliases", () => {
    const a = profile("instagram", "Alex Person", "stagealias"), b = profile("x", "Stage Persona", "publicalias");
    a.metadata!.externalUrls = [b.sourceUrl]; b.metadata!.externalUrls = [a.sourceUrl];
    expect(verifyIdentityBeforeRag([a, b])).toBe("supported-match");
  });
  it("preserves distinguishing vowel marks in non-Latin names", () => {
    expect(() => verifyIdentityBeforeRag([profile("instagram", "रोहित", "rohitprofile"), profile("x", "राहत", "rahatprofile")])).toThrow(/mismatch/);
  });
  it("uses personal websites with corroboration but not common employer websites", () => {
    const a = profile("instagram", "Jane Smith", "janeartist"), b = profile("x", "Jane Smith", "smithartwork");
    a.metadata!.biography = b.metadata!.biography = "Marine conservation researcher";
    a.metadata!.externalUrls = b.metadata!.externalUrls = ["https://janesmith.example/about"];
    expect(verifyIdentityBeforeRag([a, b])).toBe("supported-match");
    a.metadata!.externalUrls = b.metadata!.externalUrls = ["https://shared-employer.example/"];
    expect(() => verifyIdentityBeforeRag([a, b])).toThrow(/unverified/);
  });
  it("allows connected ownership links without requiring every profile to link every other profile", () => {
    const a = profile("instagram", "", "alpha"), b = profile("x", "", "beta"), c = profile("linkedin", "", "gamma");
    a.metadata!.externalUrls = [b.sourceUrl]; b.metadata!.externalUrls = [c.sourceUrl];
    expect(verifyIdentityBeforeRag([a, b, c])).toBe("supported-match");
  });
});
