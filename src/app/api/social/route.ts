import { NextResponse } from "next/server";
import { publicError } from "@/lib/http/public-error";
import { collectProfiles, collectionResponse } from "@/lib/brightdata/orchestrate";
import { parseSocialInputs } from "@/lib/validation/social";
import { requireAuthenticatedUser } from "@/lib/supabase/auth";
import { createSocialJob } from "@/lib/jobs/repository";
import { AuthenticationError } from "@/lib/supabase/auth";
import { ZodError } from "zod";

export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request); const body: unknown = await request.json();
    const rawInputs = body && typeof body === "object" && "inputs" in body ? (body as { inputs?: unknown }).inputs : undefined;
    const inputs = parseSocialInputs(rawInputs);
    const plan = await collectProfiles(inputs, body as { useAvailable?: boolean; approveCollection?: boolean; maxSpendUsd?: number });
    const useAvailable = (body as { useAvailable?: boolean }).useAvailable === true;
    if (plan.some(item => !item.snapshot) && !useAvailable) return NextResponse.json(collectionResponse(plan), { status: 409 });
    const jobs = plan.flatMap(item => item.snapshot ? [{ ...item.snapshot, profileUrl: item.profileUrl }] : []);
    if (!jobs.length) return NextResponse.json(collectionResponse(plan), { status: 409 });
    const jobId = await createSocialJob(user.id, jobs);
    // Snapshot IDs stay in the database; the browser needs only the owned job ID.
    return NextResponse.json({ status: "pending", jobId }, { status: 202 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start analysis.";
    const status = error instanceof AuthenticationError ? 401 : error instanceof ZodError || error instanceof Error && /Invalid .*public profile|one profile URL/.test(error.message) ? 400 : message.includes("not configured") ? 503 : 500;
    return NextResponse.json({ error: publicError(error) }, { status });
  }
}
