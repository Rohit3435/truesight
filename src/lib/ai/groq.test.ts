import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/config/env", () => ({ serverEnv: { groqApiKey: "test-key" }, requireServerValue: (value: string) => value }));
import { generateGroqText, groqOutputSchema } from "./groq";
afterEach(() => vi.unstubAllGlobals());

it("enforces section enums and required fields while leaving full bounds to Zod", () => {
  const schema = z.toJSONSchema(z.object({ findings: z.array(z.object({ section: z.enum(["overview", "conclusion"]), status: z.string().default("supported"), quote: z.string().min(1) })) }));
  const wire = groqOutputSchema(schema);
  expect(wire).toMatchObject({ additionalProperties: false, required: ["findings"], properties: { findings: { items: { additionalProperties: false, required: ["section", "status", "quote"], properties: { section: { enum: ["overview", "conclusion"] }, quote: { type: "string" } } } } } });
  expect(JSON.stringify(wire)).not.toContain("minLength");
  expect(JSON.stringify(wire)).not.toContain('"default"');
});

it("retries one provider schema failure with the same strict schema and model", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 400, headers: new Headers(), json: async () => ({ error: { message: "Generated JSON does not match the expected schema: missing properties experienceAlignment" } }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ finish_reason: "stop", message: { content: '{"experienceAlignment":"Limited evidence"}' } }] }) });
  vi.stubGlobal("fetch", fetchMock);
  await expect(generateGroqText("Compare evidence", "Evidence only", { type: "object", properties: { experienceAlignment: { type: "string" } } })).resolves.toContain("experienceAlignment");
  const bodies = fetchMock.mock.calls.map(call => JSON.parse(call[1].body));
  expect(bodies).toHaveLength(2);
  expect(bodies.every(body => body.model === "openai/gpt-oss-120b" && body.response_format.json_schema.strict)).toBe(true);
  expect(bodies[1].messages[0].content).toContain("Exact schema");
});

it("fails closed on a rate limit without switching providers or models", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 429, headers: new Headers(), json: async () => ({ error: { message: "Rate limit reached for model openai/gpt-oss-120b in organization example on tokens per minute. Try again in 30s" } }) })
    ;
  vi.stubGlobal("fetch", fetchMock);
  await expect(generateGroqText("test", "system", { type: "object", properties: { section: { enum: ["overview"] } } })).rejects.toThrow("rate limit");
  const bodies = fetchMock.mock.calls.map(call => JSON.parse(call[1].body));
  expect(bodies.map(body => body.model)).toEqual(["openai/gpt-oss-120b"]);
  expect(bodies.every(body => body.response_format.type === "json_schema" && body.response_format.json_schema.strict === true)).toBe(true);
});
