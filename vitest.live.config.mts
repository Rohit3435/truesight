import { defineConfig } from "vitest/config";
import { fileURLToPath, URL } from "node:url";

// Explicit opt-in live checks. RAG checks use Supabase; generation uses Groq.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "node", include: ["tests/live/*.live.ts"] },
});
