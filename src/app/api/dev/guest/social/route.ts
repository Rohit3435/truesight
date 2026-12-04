import { NextResponse } from "next/server";
import { publicError } from "@/lib/http/public-error";
import { collectProfiles, collectionResponse } from "@/lib/brightdata/orchestrate";
import { parseSocialInputs } from "@/lib/validation/social";
import { requireDevGuestMode, DevGuestDisabledError } from "@/lib/dev-guest/config";
import { consumeGuestRequest, createGuestSocialJob, findActiveGuestSocialJob } from "@/lib/dev-guest/store";
import { ZodError } from "zod";

function requestIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local-development";
}

export async function POST(request: Request) {
  try {
    requireDevGuestMode(request.url);
    if (!consumeGuestRequest(requestIp(request), request.url)) return NextResponse.json({ error: "Development guest rate limit reached. Wait a few minutes before trying again." }, { status: 429 });
    const body: unknown = await request.json();
    const rawInputs = body && typeof body === "object" && "inputs" in body ? (body as { inputs?: unknown }).inputs : undefined;
    const inputs = parseSocialInputs(rawInputs);
    const input = inputs[0];
    const profileKey = inputs.map((item) => item.profileUrl).join("\n");
    const existing = await findActiveGuestSocialJob(requestIp(request), input.platform, profileKey);
    if (existing) return NextResponse.json({ status: "pending", jobId: existing.id, guestToken: existing.token, reused: true }, { status: 202 });
    const plan = await collectProfiles(inputs, body as { useAvailable?: boolean; approveCollection?: boolean; maxSpendUsd?: number });
    const useAvailable = (body as { useAvailable?: boolean }).useAvailable === true;
    if (plan.some(item => !item.snapshot) && !useAvailable) return NextResponse.json(collectionResponse(plan), { status: 409 });
    const snapshots = plan.flatMap(item => item.snapshot ? [item.snapshot] : []);
    if (!snapshots.length) return NextResponse.json(collectionResponse(plan), { status: 409 });
    const guestJob = await createGuestSocialJob(requestIp(request), profileKey, snapshots.map((snapshot) => ({ snapshotId: snapshot!.snapshotId, platform: snapshot!.platform })));
    return NextResponse.json({ status: "pending", jobId: guestJob.id, guestToken: guestJob.token }, { status: 202 });
  } catch (error) {
    const status = error instanceof DevGuestDisabledError ? 404 : error instanceof ZodError || error instanceof Error && /Invalid .*public profile|one profile URL/.test(error.message) ? 400 : error instanceof Error && error.message.includes("not configured") ? 503 : 500;
    return NextResponse.json({ error: status === 404 ? "Not found." : publicError(error) }, { status });
  }
}
