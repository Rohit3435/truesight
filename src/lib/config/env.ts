/** Centralized environment access prevents accidental client-side secrets. */
export const serverEnv = {
  brightDataToken: process.env.BRIGHT_DATA_API_TOKEN,
  brightDataInstagramDatasetId: process.env.BRIGHT_DATA_INSTAGRAM_DATASET_ID,
  brightDataLinkedInDatasetId: process.env.BRIGHT_DATA_LINKEDIN_DATASET_ID,
  brightDataXDatasetId: process.env.BRIGHT_DATA_X_DATASET_ID,
  groqApiKey: process.env.GROQ_API_KEY,
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
};

export function requireServerValue(value: string | undefined, name: string): string {
  if (!value) throw new Error(`${name} is not configured. Add it to the server environment.`);
  return value;
}
