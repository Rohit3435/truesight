import "server-only";
import { findReusableCollection } from "./client";
import { triggerReservedCollection } from "./reservations";
import { publicError } from "@/lib/http/public-error";
import { authorizeCollections, type CollectionApproval } from "./authorization";
import type { SocialInput, SocialJob } from "@/types/analysis";

const collections = new Map<string, Promise<SocialJob>>();
const keyFor = (input: SocialInput) => `${input.platform}:${input.profileUrl}`;

/** Cache-first, independent planning. Unknown pricing/quota never authorizes a trigger. */
export async function planCollections(inputs: SocialInput[]) {
  const outcomes = await Promise.allSettled(inputs.map(input => collections.get(keyFor(input)) ?? findReusableCollection(input.platform, input.profileUrl)));
  for (const outcome of outcomes) if (outcome.status === "rejected") console.warn("[collection-cache]", outcome.reason instanceof Error ? outcome.reason.message : "Cache lookup failed");
  return outcomes.map((outcome, index) => ({
    ...inputs[index],
    snapshot: outcome.status === "fulfilled" ? outcome.value : undefined,
    status: outcome.status === "fulfilled" && outcome.value ? "cached" : outcome.status === "rejected" ? "failed" : "approval-required",
    message: outcome.status === "rejected" ? "This profile is temporarily unavailable." : outcome.value ? "Using saved public profile information." : "New public profile information is needed.",
  }));
}

export async function collectProfiles(inputs: SocialInput[], options: CollectionApproval & { useAvailable?: boolean } = {}) {
  const plan = await planCollections(inputs);
  const missing = plan.filter(item => item.status === "approval-required");
  if (!missing.length || options.useAvailable === true) return plan;
  try { await authorizeCollections(missing, options); }
  catch (error) {
    for (const item of missing) item.message = error instanceof Error ? error.message : "Collection authorization failed.";
    return plan;
  }
  // Authorization covers the whole batch before any trigger. Failures stay platform-specific.
  await Promise.all(missing.map(async item => {
    const key = keyFor(item);
    let pending = collections.get(key);
    if (!pending) { pending = triggerReservedCollection(item); collections.set(key, pending); }
    try { item.snapshot = await pending; item.status = "collecting"; item.message = "Bright Data collection started."; }
    catch (error) { collections.delete(key); item.status = "failed"; item.message = error instanceof Error ? error.message : "Collection failed."; console.warn("[collection-start]", item.platform, item.message); }
  }));
  return plan;
}

export function collectionResponse(plan: Awaited<ReturnType<typeof planCollections>>) {
  return {
    requiresCollectionApproval: true,
    jobs: plan.map(({ platform, profileUrl, status, message }) => ({ platform, profileUrl, status, message: /Bright Data|quota|snapshot|billing|permission|migration|not configured/i.test(message) ? publicError(new Error(message)) : message })),
    canUseAvailable: plan.some(item => item.snapshot),
    error: plan.some(item => !item.snapshot) ? "Some public profile information is unavailable. You can continue with the available profiles or try again shortly." : "",
  };
}
