import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/rag/supabase", () => ({ getSupabaseAdmin: () => ({ auth: { getUser } }) }));

import { AuthenticationError, requireAuthenticatedUser } from "./auth";

describe("server-side session verification", () => {
  beforeEach(() => getUser.mockReset());

  it("rejects a request without a token", async () => {
    await expect(requireAuthenticatedUser(new Request("https://example.test"))).rejects.toBeInstanceOf(AuthenticationError);
    expect(getUser).not.toHaveBeenCalled();
  });

  it("accepts only a user returned by Supabase", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "verified-user" } }, error: null });
    const request = new Request("https://example.test", { headers: { Authorization: "Bearer valid-token" } });
    await expect(requireAuthenticatedUser(request)).resolves.toEqual({ id: "verified-user" });
    expect(getUser).toHaveBeenCalledWith("valid-token");
  });

  it("rejects expired or invalid sessions", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new Error("expired") });
    const request = new Request("https://example.test", { headers: { Authorization: "Bearer expired-token" } });
    await expect(requireAuthenticatedUser(request)).rejects.toBeInstanceOf(AuthenticationError);
  });
});
