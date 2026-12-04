import { describe, expect, it, vi } from "vitest";
const generate = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
import { planIntelligence } from "./intelligence-plan";

describe("LLM-free category retrieval planning", () => {
  it("plans distinct platform-appropriate queries without spending a generation request", async () => {
    const plan = await planIntelligence(["instagram", "linkedin", "x"].map((platform) => ({ platform: platform as "instagram" | "linkedin" | "x", sourceUrl: `https://${platform}.com/example`, text: "Public evidence" })));
    expect(new Set(plan.questions.map((item) => item.question)).size).toBe(plan.questions.length);
    expect(plan.questions.some((item) => item.category === "professional")).toBe(true);
    expect(plan.questions.some((item) => item.category === "cross-platform")).toBe(true);
    expect(generate).not.toHaveBeenCalled();
  });
  it("does not compare accounts when only one platform was submitted", async () => {
    const plan = await planIntelligence([{ platform: "instagram", sourceUrl: "https://instagram.com/example", text: "Public evidence" }]);
    expect(plan.questions.some((item) => item.category === "cross-platform")).toBe(false);
  });
});
