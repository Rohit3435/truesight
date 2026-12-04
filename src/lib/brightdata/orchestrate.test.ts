import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { lookup, trigger, authorize } = vi.hoisted(() => ({ lookup: vi.fn(), trigger: vi.fn(), authorize: vi.fn() }));
vi.mock("./client", () => ({ findReusableCollection: lookup, triggerProfileCollection: trigger }));
vi.mock("./reservations", () => ({ triggerReservedCollection: (input: { platform: string; profileUrl: string }) => trigger(input.platform, input.profileUrl) }));
vi.mock("./authorization", () => ({ authorizeCollections: authorize }));
import { collectionResponse, planCollections, collectProfiles } from "./orchestrate";
import { parseSocialInputs } from "@/lib/validation/social";

const inputs = parseSocialInputs([
  { platform: "instagram", profileUrl: "https://www.instagram.com/hr__rohit?hvrq=dnd2MXNxc3MxY3o0&utm_source=qr" },
  { platform: "x", profileUrl: "https://x.com/BeingSalmanKhan" },
  { platform: "linkedin", profileUrl: "https://www.linkedin.com/in/anshagarwaal/" },
]);
describe("independent multi-platform collection planning", () => {
  beforeEach(() => { lookup.mockReset(); trigger.mockReset(); authorize.mockReset(); });
  it("accepts and normalizes all supplied URLs without tracking parameters", () => {
    expect(inputs).toHaveLength(3);
    expect(inputs[0].profileUrl).toBe("https://www.instagram.com/hr__rohit/");
    expect(inputs[2].profileUrl).toBe("https://x.com/beingsalmankhan/");
    expect(() => parseSocialInputs([inputs[0], inputs[0]])).toThrow(/one profile/);
    expect(() => parseSocialInputs([{ platform: "x", profileUrl: inputs[0].profileUrl }])).toThrow(/Invalid x/);
    expect(parseSocialInputs([inputs[0]])).toHaveLength(1);
    expect(parseSocialInputs(inputs.slice(0, 2))).toHaveLength(2);
  });
  it("checks all platforms and preserves cached successes when another fails", async () => {
    lookup.mockImplementation(async platform => {
      if (platform === "x") throw new Error("quota unavailable");
      if (platform === "linkedin") return undefined;
      return { platform, snapshotId: "cached", status: "ready" };
    });
    const plan = await planCollections(inputs);
    expect(lookup).toHaveBeenCalledTimes(3);
    expect(plan.map(item => item.status)).toEqual(["cached", "approval-required", "failed"]);
    expect(collectionResponse(plan)).toMatchObject({ canUseAvailable: true, requiresCollectionApproval: true });
    expect(JSON.stringify(collectionResponse(plan))).not.toContain("snapshotId");
  });
  it("blocks all fresh collections when free quotas are unverified", async () => {
    lookup.mockResolvedValue(undefined);
    const result = collectionResponse(await planCollections(inputs));
    expect(result.canUseAvailable).toBe(false);
    expect(result.jobs).toHaveLength(3);
    expect(result.jobs.every(item => item.message.includes("New public profile"))).toBe(true);
  });
  it("starts three approved fresh collections and reuses them on resubmission", async () => {
    lookup.mockResolvedValue(undefined);
    authorize.mockResolvedValue(undefined);
    trigger.mockImplementation(async platform => ({ platform, snapshotId: `new-${platform}`, status: "starting" }));
    const first = await collectProfiles(inputs);
    expect(authorize).toHaveBeenCalledWith(inputs.map(input => expect.objectContaining(input)), {});
    expect(first.every(item => item.snapshot)).toBe(true);
    expect(trigger).toHaveBeenCalledTimes(3);
    await collectProfiles(inputs);
    expect(trigger).toHaveBeenCalledTimes(3);
  });
});
