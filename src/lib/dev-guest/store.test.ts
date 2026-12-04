import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("./storage", () => ({ readGuestObject: vi.fn(), writeGuestObject: vi.fn() }));
import { consumeGuestRequest } from "./store";
import { isLocalDevGuestRequest, requireDevGuestMode } from "./config";
afterEach(() => vi.unstubAllEnvs());

it("allows repeated loopback testing without consuming or resetting the protected allowance", () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_DEV_GUEST_MODE", "true");
  const ip = "shared-test-ip";
  for (let i = 0; i < 6; i++) expect(consumeGuestRequest(ip, "http://dev.example/scan")).toBe(true);
  expect(consumeGuestRequest(ip, "http://dev.example/scan")).toBe(false);
  for (let i = 0; i < 50; i++) expect(consumeGuestRequest(ip, "http://localhost:3000/api/dev/guest/social")).toBe(true);
  expect(consumeGuestRequest(ip, "http://dev.example/scan")).toBe(false);
});

it("recognizes only exact loopback hosts with explicit development opt-in", () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_DEV_GUEST_MODE", "true");
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) expect(isLocalDevGuestRequest(`http://${host}:3000/api/dev/guest/social`)).toBe(true);
  for (const url of ["http://localhost.evil.test", "http://192.168.1.17:3000", "invalid", undefined]) expect(isLocalDevGuestRequest(url)).toBe(false);
  vi.stubEnv("ENABLE_DEV_GUEST_MODE", "false");
  expect(isLocalDevGuestRequest("http://localhost:3000")).toBe(false);
});

it("preserves the limiter and disables guest access in production", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("ENABLE_DEV_GUEST_MODE", "true");
  for (let i = 0; i < 6; i++) expect(consumeGuestRequest("production-test-ip", "http://localhost:3000")).toBe(true);
  expect(consumeGuestRequest("production-test-ip", "http://localhost:3000")).toBe(false);
  expect(() => requireDevGuestMode()).toThrow("not enabled");
});
