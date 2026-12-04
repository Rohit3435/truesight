import { NextResponse } from "next/server";
import { publicError } from "@/lib/http/public-error";
import { analyzeResumeWithRag } from "@/lib/rag/resume-rag";
import { combineExtractedDocuments, extractDocumentTexts, MAX_TOTAL_FILE_BYTES } from "@/lib/documents/extract";
import { AuthenticationError, requireAuthenticatedUser } from "@/lib/supabase/auth";
import { createResumeJob, updateOwnedJob } from "@/lib/jobs/repository";

export const runtime = "nodejs";
export const maxDuration = 180;
/** Processes uploaded files in memory and never writes resumes to the server filesystem. */
export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const form = await request.formData();
    const resumeFiles = [...form.getAll("resumeFiles"), ...form.getAll("resume")].filter((value): value is File => value instanceof File && value.size > 0);
    const jobFiles = [...form.getAll("jobFiles"), ...form.getAll("jobFile")].filter((value): value is File => value instanceof File && value.size > 0);
    const jobText = form.get("jobText");
    if ([...resumeFiles, ...jobFiles].reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_FILE_BYTES) return NextResponse.json({ error: "Keep all attachments together under 4 MB." }, { status: 413 });
    if (!resumeFiles.length) return NextResponse.json({ error: "Attach at least one resume or supporting document." }, { status: 400 });
    const resumeText = combineExtractedDocuments(await extractDocumentTexts(resumeFiles, "resume"));
    const description = `${combineExtractedDocuments(await extractDocumentTexts(jobFiles, "job-description"))}${typeof jobText === "string" && jobText.trim() ? `\n\nDOCUMENT: Pasted job description\n${jobText.trim()}` : ""}`.trim();
    if (!description) return NextResponse.json({ error: "Upload a job description or paste its text." }, { status: 400 });
    if (!resumeText) return NextResponse.json({ error: "No readable text was found in the resume." }, { status: 422 });
    const jobId = await createResumeJob(user.id);
    try {
      const token = request.headers.get("authorization")!.replace(/^Bearer\s+/i, "");
      const report = await analyzeResumeWithRag(user.id, jobId, token, resumeText, description);
      // Persist only the generated report and its selected evidence, never the raw files.
      await updateOwnedJob(user.id, jobId, { status: "completed", result: { report } });
      return NextResponse.json({ report, jobId });
    } catch (failure) {
      await updateOwnedJob(user.id, jobId, { status: "failed", error_message: publicError(failure) });
      throw failure;
    }
  } catch (error) {
    console.error("[resume]", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: publicError(error) }, { status: error instanceof AuthenticationError ? 401 : 500 });
  }
}
