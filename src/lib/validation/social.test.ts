import { describe, expect, it } from "vitest";
import { isSupportedProfileUrl } from "./social";

describe("public social profile validation", () => {
  it("accepts matching public platform URLs", () => {
    expect(isSupportedProfileUrl("instagram", "https://instagram.com/example")).toBe(true);
    expect(isSupportedProfileUrl("linkedin", "https://www.linkedin.com/in/example")).toBe(true);
    expect(isSupportedProfileUrl("x", "https://x.com/example")).toBe(true);
  });
  it("rejects URLs from another platform", () => {
    expect(isSupportedProfileUrl("instagram", "https://x.com/example")).toBe(false);
    expect(isSupportedProfileUrl("instagram", "https://instagram.com/p/post-id")).toBe(false);
    expect(isSupportedProfileUrl("x", "http://x.com/example")).toBe(false);
  });
});
