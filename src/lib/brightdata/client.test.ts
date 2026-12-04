import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/config/env", () => ({
  serverEnv: { brightDataToken: "test-token", brightDataInstagramDatasetId: "dataset-1" },
  requireServerValue: (value: string | undefined, name: string) => { if (!value) throw new Error(`${name} is not configured.`); return value; },
}));
import { getCollectionStatus, triggerProfileCollection } from "./client";

describe("Bright Data request handling", () => {
  beforeEach(() => vi.unstubAllGlobals());

  it("triggers a dataset with a server-side bearer token", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ snapshot_id: "snapshot-1" }) });
    vi.stubGlobal("fetch", fetchMock);
    await expect(triggerProfileCollection("instagram", "https://instagram.com/example")).resolves.toMatchObject({ snapshotId: "snapshot-1" });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer test-token");
  });

  it("reports provider rate limits", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    await expect(triggerProfileCollection("instagram", "https://instagram.com/example")).rejects.toThrow("rate limit");
  });

  it("reports other provider failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503, text: async () => "Provider unavailable" }));
    await expect(triggerProfileCollection("instagram", "https://instagram.com/example")).rejects.toThrow("503");
  });

  it("accepts the documented ready snapshot status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ snapshot_id: "snapshot-1", status: "ready" }) }));
    await expect(getCollectionStatus("snapshot-1")).resolves.toMatchObject({ snapshotId: "snapshot-1", status: "ready" });
  });

  it("rejects a provider response without a snapshot id", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
    await expect(triggerProfileCollection("instagram", "https://instagram.com/example")).rejects.toThrow("snapshot ID");
  });

  it("rejects an unknown provider status instead of polling forever", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "queued" }) }));
    await expect(getCollectionStatus("snapshot-1")).rejects.toThrow("unknown snapshot status");
  });

  it("fails clearly when a platform dataset is not configured", async () => {
    await expect(triggerProfileCollection("linkedin", "https://linkedin.com/in/example")).rejects.toThrow("not configured");
  });
});
