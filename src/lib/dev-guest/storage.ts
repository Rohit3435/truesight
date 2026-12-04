import "server-only";
import { getSupabaseAdmin } from "@/lib/rag/supabase";
import { requireDevGuestMode } from "./config";
import { randomUUID } from "node:crypto";

const BUCKET = "truesight-development-private";
let ready: Promise<void> | undefined;
async function storage() {
  requireDevGuestMode();
  const admin = getSupabaseAdmin();
  ready ??= (async () => {
    const { error } = await admin.storage.createBucket(BUCKET, { public: false });
    if (error && !/already exists|duplicate/i.test(error.message)) throw new Error(`Guest storage initialization failed: ${error.message}`);
  })().catch((error) => { ready = undefined; throw error; });
  await ready;
  return admin.storage.from(BUCKET);
}
export async function readGuestObject<T>(path: string): Promise<T | undefined> {
  const { data, error } = await (await storage()).download(path, { cacheNonce: randomUUID() }, { cache: "no-store" });
  if (error) {
    if (error.message.toLowerCase().includes("not found") || String(error.statusCode) === "404") return;
    throw new Error(`Guest storage read failed: ${error.message}`);
  }
  return JSON.parse(await data.text()) as T;
}
export async function writeGuestObject(path: string, value: unknown) {
  const { error } = await (await storage()).upload(path, JSON.stringify(value), { contentType: "application/json", cacheControl: "0", upsert: true });
  if (error) throw new Error(`Guest storage write failed: ${error.message}`);
}

/** Exclusive object creation prevents duplicate work across server instances. */
export async function claimGuestJob(id: string): Promise<(() => Promise<void>) | undefined> {
  const bucket = await storage();
  const path = `leases/${id}.json`;
  const existing = await readGuestObject<{ expires: number }>(path);
  if (existing && existing.expires > Date.now()) return;
  if (existing) {
    const { error } = await bucket.remove([path]);
    if (error) throw new Error("Could not clear expired guest analysis lease.");
  }
  const owner = randomUUID();
  const { error } = await bucket.upload(path, JSON.stringify({ owner, expires: Date.now() + 360_000 }), { contentType: "application/json", upsert: false });
  if (error) {
    if (/already exists|duplicate/i.test(error.message)) return;
    throw new Error(`Could not claim guest analysis: ${error.message}`);
  }
  return async () => {
    const lease = await readGuestObject<{ owner: string }>(path);
    if (lease?.owner === owner) await bucket.remove([path]);
  };
}
