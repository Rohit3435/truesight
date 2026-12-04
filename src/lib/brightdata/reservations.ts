import "server-only";
import { createHash } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/rag/supabase";
import { getFreeCollectionCredits, triggerProfileCollection } from "./client";
import type { SocialInput, SocialJob } from "@/types/analysis";

/** The DB transaction is the authority across Vercel instances, not an in-memory map. */
export async function triggerReservedCollection(input: SocialInput): Promise<SocialJob> {
  const key = createHash("sha256").update(new Date().toISOString().slice(0, 7) + ":" + input.platform + ":" + input.profileUrl).digest("hex");
  const db = getSupabaseAdmin();
  const previous = await db.from("collection_reservations").select("snapshot").eq("profile_key", key).maybeSingle();
  if (previous.error) throw new Error("Collection safeguards are not configured. Apply the full-text migration.");
  if (previous.data?.snapshot) return previous.data.snapshot as SocialJob;
  const quota = await getFreeCollectionCredits();
  if (!quota.is_enabled) throw new Error("Verified free collection credits are unavailable.");
  const { data, error } = await db.rpc("reserve_free_collection", { profile_key_input: key, credits_input: Math.floor(quota.left_credits) });
  if (error || data !== true) throw new Error("Collection is already pending or verified free credits are insufficient. Please try again shortly.");
  // Never release a reservation after an uncertain network outcome.
  const snapshot = await triggerProfileCollection(input.platform, input.profileUrl);
  const saved = await db.from("collection_reservations").update({ snapshot, state: "started" }).eq("profile_key", key);
  if (saved.error) throw new Error("Collection started, but its reference could not be saved. Please try again later.");
  return snapshot;
}
