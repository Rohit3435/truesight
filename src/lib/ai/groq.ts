import "server-only";
import { requireServerValue, serverEnv } from "@/lib/config/env";

export const GROQ_MODEL = "openai/gpt-oss-120b";
export class GroqProviderError extends Error {
  constructor(readonly status: number, message: string, private readonly canRetry?: boolean, readonly retryAfterMs = 0) {
    super(message); this.name = "GroqProviderError";
  }
  get retryable() { return this.canRetry ?? [429, 500, 502, 503, 504].includes(this.status); }
}
/** Keep the wire grammar small; full bounds and citation checks still run in Zod. */
export function groqOutputSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const result = { ...schema };
  for (const key of ["$schema", "default", "minLength", "maxLength", "minItems", "maxItems", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "pattern", "format"]) delete result[key];
  if (result.properties && typeof result.properties === "object") {
    result.properties = Object.fromEntries(Object.entries(result.properties).map(([key, value]) => [key, groqOutputSchema(value as Record<string, unknown>)]));
    result.required = Object.keys(result.properties as object);
    result.additionalProperties = false;
  }
  if (result.items && typeof result.items === "object") result.items = groqOutputSchema(result.items as Record<string, unknown>);
  for (const key of ["anyOf", "oneOf", "allOf"]) if (Array.isArray(result[key])) result[key] = (result[key] as Record<string, unknown>[]).map(groqOutputSchema);
  if (result.$defs && typeof result.$defs === "object") result.$defs = Object.fromEntries(Object.entries(result.$defs).map(([key, value]) => [key, groqOutputSchema(value as Record<string, unknown>)]));
  return result;
}


let cooldownUntil = 0;
let availableTokens = 8000, updatedAt = Date.now(), reservedTokens = 0;
function reserveTokens(estimate: number) {
  const now = Date.now();
  availableTokens = Math.min(8000, availableTokens + (now - updatedAt) * 8000 / 60000);
  updatedAt = now;
  const shortfall = estimate - (availableTokens - reservedTokens);
  if (shortfall > 0) throw new GroqProviderError(429, "Analysis capacity is temporarily busy.", true, Math.ceil(shortfall * 60000 / 8000) + 250);
  reservedTokens += estimate;
  return () => { reservedTokens -= estimate; };
}
function retryAfterMs(response: Response, message: string): number {
  const seconds = Number(response.headers.get("retry-after"));
  if (seconds > 0 && Number.isFinite(seconds)) return Math.min(300000, Math.max(1000, seconds * 1000));
  const match = message.match(/try again in ([\d.]+)(ms|s)/i);
  return match ? Math.min(300000, Math.max(500, Number(match[1]) * (match[2].toLowerCase() === "ms" ? 1 : 1000))) : 30000;
}

/** One provider and one model. Retry only recoverable output-validation failures. */
export async function generateGroqText(prompt: string, systemInstruction?: string, responseJsonSchema?: Record<string, unknown>): Promise<string> {
  const key = requireServerValue(serverEnv.groqApiKey, "GROQ_API_KEY");
  if (cooldownUntil > Date.now()) throw new GroqProviderError(429, "Analysis rate limit cooldown is active.", true, cooldownUntil - Date.now());
  const schema = responseJsonSchema ? groqOutputSchema(responseJsonSchema) : undefined;
  const required = schema?.properties ? Object.keys(schema.properties as object).join(", ") : "";
  let repair = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const system = (systemInstruction ?? "Return valid JSON.") + (required ? "\nRequired root properties: " + required + ". Include every property, even empty arrays or a concise evidence-limited string. Keep the response concise." : "") + repair;
    const messages = [{ role: "system", content: system }, { role: "user", content: prompt }];
    // Conservative input estimate keeps the request reservation under the existing free TPM ceiling.
    const inputEstimate = Math.ceil((JSON.stringify(messages).length + JSON.stringify(schema ?? {}).length) / 3);
    const shortStage = Boolean(schema?.properties && ("assessments" in (schema.properties as object) || "queries" in (schema.properties as object)));
    const completionBudget = Math.min(shortStage ? (attempt ? 1536 : 1024) : (attempt ? 3072 : 2304), Math.max(2048, 7600 - inputEstimate));
    const release = reserveTokens(Math.ceil((JSON.stringify(messages).length + JSON.stringify(schema ?? {}).length) / 4) + completionBudget);
    let response: Response;
    try {
      response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body: JSON.stringify({
          model: GROQ_MODEL, messages,
          response_format: schema ? { type: "json_schema", json_schema: { name: "truesight_report", strict: true, schema } } : { type: "json_object" },
          max_completion_tokens: completionBudget, reasoning_effort: "low",
        }), cache: "no-store", signal: AbortSignal.timeout(45000),
      });
    } catch { throw new GroqProviderError(503, "Analysis timed out. Please try again shortly.", true, 5000); }
    finally { release(); }
    const data = await response.json().catch(() => ({})) as { choices?: Array<{ finish_reason?: string; message?: { content?: string } }>; error?: { message?: string }; usage?: { total_tokens?: number } };
    const remaining = Number(response.headers?.get("x-ratelimit-remaining-tokens"));
    if (response.headers?.has("x-ratelimit-remaining-tokens") && Number.isFinite(remaining)) availableTokens = remaining;
    else if (data.usage?.total_tokens) availableTokens = Math.max(0, availableTokens - data.usage.total_tokens);
    updatedAt = Date.now();
    if (!response.ok) {
      const detail = (data.error?.message ?? "Generation failed").replaceAll(key, "[redacted]");
      const retry = retryAfterMs(response, detail);
      console.error("[groq]", { model: GROQ_MODEL, status: response.status, detail: detail.slice(0, 700), retryAfterMs: retry });
      if (response.status === 400 && schema && /missing properties|Generated JSON does not match|max completion tokens reached/i.test(detail) && attempt === 0) {
        repair = "\nThe previous generation omitted required properties or was too long. Return a COMPLETE concise object. Keep the requested overview length; limit other explanations to 25 words, at most 6 social findings or 6 resume requirements, and 2 entries per optional array. Exact schema: " + JSON.stringify(schema);
        continue;
      }
      if (response.status === 429) cooldownUntil = Date.now() + retry;
      throw new GroqProviderError(response.status, response.status === 429 ? "Analysis rate limit reached. Please try again shortly." : "Analysis generation failed.", [429,500,502,503,504].includes(response.status), retry);
    }
    const choice = data.choices?.[0];
    if (!choice?.message?.content || choice.finish_reason === "length") throw new GroqProviderError(502, "The report was incomplete. Please retry using the saved evidence.", true, 5000);
    console.info("[groq]", { model: GROQ_MODEL, usage: data.usage });
    return choice.message.content;
  }
  throw new GroqProviderError(502, "The report could not satisfy its output schema.", false);
}
