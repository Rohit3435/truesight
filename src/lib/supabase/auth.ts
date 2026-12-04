import "server-only";
import { getSupabaseAdmin } from "@/lib/rag/supabase";

export class AuthenticationError extends Error {}

/** Verifies the bearer token with Supabase; a browser-provided user id is never trusted. */
export async function requireAuthenticatedUser(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new AuthenticationError("Authentication is required.");
  const { data, error } = await getSupabaseAdmin().auth.getUser(token);
  if (error || !data.user) throw new AuthenticationError("Your session is invalid or expired.");
  return data.user;
}
