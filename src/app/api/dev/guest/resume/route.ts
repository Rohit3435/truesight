import { NextResponse } from "next/server";
import { publicError } from "@/lib/http/public-error";
import { combineExtractedDocuments, extractDocumentTexts, MAX_TOTAL_FILE_BYTES } from "@/lib/documents/extract";
import { analyzeGuestResumeWithRag } from "@/lib/dev-guest/rag";
import { requireDevGuestMode, DevGuestDisabledError } from "@/lib/dev-guest/config";
import { consumeGuestRequest } from "@/lib/dev-guest/store";

function requestIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local-development";
}

export const runtime = "nodejs";
export const maxDuration = 180;

export async function POST(request: Request) {
  try {
    requireDevGuestMode(request.url);
    if (!consumeGuestRequest(requestIp(request), request.url)) return NextResponse.json({ error: "Development guest rate limit reached. Wait a few minutes before trying again." }, { status: 429 });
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
    const report = await analyzeGuestResumeWithRag(resumeText, description);
    return NextResponse.json({ report });
  } catch (error) {
    const status = error instanceof DevGuestDisabledError ? 404 : 500;
    return NextResponse.json({ error: status === 404 ? "Not found." : publicError(error) }, { status });
  }
}
