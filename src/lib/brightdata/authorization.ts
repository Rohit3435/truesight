import "server-only";
import { getFreeCollectionCredits } from "./client";
import type { SocialInput } from "@/types/analysis";

export type CollectionApproval = { approveCollection?: boolean; maxSpendUsd?: number };
// Conservatively reserve credits for this server's requests through the current month.
// Do not release after triggering: provider usage accounting can lag collection startup.
let reservationMonth = "";
let reservedCredits = 0;

export async function authorizeCollections(inputs: SocialInput[], approval: CollectionApproval) {
  // Retain compatibility with existing callers, but ignore all paid approvals.
  void approval;
  if (!inputs.length) return;
  const month = new Date().toISOString().slice(0, 7);
  if (reservationMonth !== month) { reservationMonth = month; reservedCredits = 0; }
  let freeError = "";
  try {
    const quota = await getFreeCollectionCredits();
    // One record per profile, with one extra credit for provider rounding.
    if (quota.is_enabled && quota.left_credits >= reservedCredits + inputs.length + 1) {
      reservedCredits += inputs.length;
      return;
    }
    freeError = `Bright Data free credits unavailable: enabled=${quota.is_enabled}, remaining=${quota.left_credits}, required=${inputs.length} plus pending reservations.`;
  } catch (error) { freeError = error instanceof Error ? error.message : "Could not verify Bright Data free quota."; }

  throw new Error(`${freeError} Fresh collection is allowed only when verified free credits cover it. No paid fallback or charges are authorized.`);
}
