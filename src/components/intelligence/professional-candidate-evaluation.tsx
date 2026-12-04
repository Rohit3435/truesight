"use client";

import { FormEvent, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import type { ResumeReport } from "@/lib/analysis/resume-analysis";
import { UploadDropzone } from "@/components/documents/upload-dropzone";
import { ResumeReportDashboard } from "@/components/resume/resume-report-dashboard";

export function ProfessionalCandidateEvaluation() {
  const [report, setReport] = useState<ResumeReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resumeFiles, setResumeFiles] = useState<File[]>([]);
  const [jobFiles, setJobFiles] = useState<File[]>([]);
  const [jobText, setJobText] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setLoading(true);
    try {
      const form = new FormData();
      resumeFiles.forEach((file) => form.append("resumeFiles", file));
      jobFiles.forEach((file) => form.append("jobFiles", file));
      form.append("jobText", jobText);
      const config = await fetch("/api/dev/guest/config", { cache: "no-store" }).then((response) => response.json() as Promise<{ enabled?: boolean }>);
      const headers: HeadersInit = {};
      let endpoint = "/api/dev/guest/resume";
      if (config.enabled !== true) {
        const { data: { session } } = await createBrowserSupabaseClient().auth.getSession();
        if (!session) throw new Error("Sign in before generating a candidate evaluation.");
        endpoint = "/api/resume"; headers.Authorization = `Bearer ${session.access_token}`;
      }
      const response = await fetch(endpoint, { method: "POST", headers, body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not generate the candidate evaluation.");
      setReport(data.report);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not generate the candidate evaluation."); }
    finally { setLoading(false); }
  }
  return <section className="mt-8 rounded-2xl border border-purple-200 bg-white p-6 shadow-sm"><h2 className="text-xl font-semibold text-purple-950">Professional Candidate Evaluation</h2><p className="mt-2 text-sm text-slate-600">Optional document-only analysis. Social evidence is not used to infer suitability or protected characteristics.</p><form onSubmit={submit} className="mt-5 space-y-3"><UploadDropzone label="Resume and supporting documents" files={resumeFiles} setFiles={setResumeFiles} accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv,.rtf,.odt,.ods,.odp" /><UploadDropzone label="Job description and requirements" files={jobFiles} setFiles={setJobFiles} accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv,.rtf,.odt,.ods,.odp" /><label className="block text-sm font-medium text-slate-700">Or paste job description<textarea value={jobText} onChange={(event) => setJobText(event.target.value)} rows={5} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm" placeholder="Paste the complete job description" /></label><p className="text-xs text-slate-500">PDF, DOCX, XLSX, PPTX, TXT, CSV, RTF, ODT, ODS and ODP extraction is supported. Legacy DOC/XLS/PPT and image OCR are not enabled.</p><button disabled={loading} className="w-fit rounded-lg bg-purple-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{loading ? "Analyzing resume and job description…" : "Generate Comprehensive Candidate Report"}</button></form>{error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}{report && <ResumeReportDashboard report={report} />}</section>;
}
