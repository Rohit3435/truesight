import { describe, expect, it } from "vitest";
import { normalizeBrightDataRows } from "./normalize";
describe("Bright Data normalization", () => {
  it("retains website links and derives profile usernames for identity comparison", () => {
    const [item] = normalizeBrightDataRows("x", [{ url: "https://x.com/exampleperson", profile_name: "Example Person", external_link: "http://exampleperson.test/", biography: "Marine researcher" }]);
    expect(item.metadata).toMatchObject({ username: "exampleperson", externalUrls: ["http://exampleperson.test/"] });
  });
  it("preserves LinkedIn professional details and nested X discussion evidence", () => {
    const linkedIn = normalizeBrightDataRows("linkedin", [{ url: "https://linkedin.com/in/example", full_name: "Example", headline: "Engineer", experience: [{ title: "Developer" }], education: [{ degree: "BSc" }] }]);
    expect(linkedIn[0].text).toContain("Developer");
    expect(linkedIn[0].metadata?.name).toBe("Example");
    const x = normalizeBrightDataRows("x", [{ url: "https://x.com/example", account: "example", tweets: [{ url: "https://x.com/example/status/1", text: "A public discussion", date: "2026-11-01" }] }]);
    expect(x[1]).toMatchObject({ text: "A public discussion", platform: "x", publishedAt: "2026-11-01", profileUrl: "https://x.com/example" });
  });
  it("retains long originals without truncating citation evidence", () => {
    const text = "Original caption ".repeat(700);
    expect(normalizeBrightDataRows("instagram", [{ url: "https://instagram.com/p/example", caption: text }])[0].text).toBe(text);
  });
  it("extracts Instagram biographies, provider metadata, and nested post captions", () => {
    const evidence = normalizeBrightDataRows("instagram", [{ profile_name: "Example", biography: "Public biography", followers: 42, profile_url: "https://instagram.com/example", posts: [{ caption: "A public post", url: "https://instagram.com/p/example" }] }]);
    expect(evidence).toHaveLength(2);
    expect(evidence[0].text).toContain("biography: Public biography");
    expect(evidence[0].text).toContain("followers: 42");
    expect(evidence[1]).toMatchObject({ text: "A public post", sourceUrl: "https://instagram.com/p/example" });
  });
  it("keeps public evidence and removes malformed rows", () => {
    expect(normalizeBrightDataRows("x", [{ text: "Public post", url: "https://x.com/a" }, null])).toEqual([{ platform: "x", text: "Public post", sourceUrl: "https://x.com/a", publishedAt: undefined }]);
  });
  it("does not pass unsafe provider links into the evidence dashboard", () => {
    expect(normalizeBrightDataRows("x", [{ text: "bad link", url: "javascript:alert(1)" }])).toEqual([]);
  });
});
