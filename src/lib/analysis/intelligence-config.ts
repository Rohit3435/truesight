function integer(name: string, fallback: number, min: number, max: number) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  return value;
}
export function intelligenceConfig() {
  return {
    maxItems: integer("INTELLIGENCE_MAX_ITEMS", 200, 1, 1000),
    maxChunks: integer("INTELLIGENCE_MAX_CHUNKS", 240, 1, 1000),
    retrievalPerCategory: integer("INTELLIGENCE_RETRIEVAL_K", 6, 1, 12),
    contextCharacters: integer("INTELLIGENCE_CONTEXT_CHARACTERS", 10000, 4000, 16000),
  };
}
