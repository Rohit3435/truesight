"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import type { ResumeReport } from "@/lib/analysis/resume-analysis";
import { UploadDropzone } from "@/components/documents/upload-dropzone";
import { ResumeReportDashboard } from "@/components/resume/resume-report-dashboard";

export default function ResumeAnalyzerPage() {
  const [report, setReport] = useState<ResumeReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [guestMode, setGuestMode] = useState(false);
  const [resumeFiles, setResumeFiles] = useState<File[]>([]);
  const [jobFiles, setJobFiles] = useState<File[]>([]);
  const [jobText, setJobText] = useState("");
  const router = useRouter();

  useEffect(() => {
    let active = true;
    async function loadSessionAndReport() {
      const config = await fetch("/api/dev/guest/config", { cache: "no-store" }).then((response) => response.json() as Promise<{ enabled?: boolean }>).catch(() => ({ enabled: false }));
      if (config.enabled === true) {
        if (active) setGuestMode(true);
        return;
      }
      const { data: { session } } = await createBrowserSupabaseClient().auth.getSession();
      if (!session) { router.push("/login"); return; }
      // A history entry passes a saved report through browser storage. Only
      // the authenticated history API can provide the underlying record.
      const saved = sessionStorage.getItem("resumeReport");
      sessionStorage.removeItem("resumeReport");
      if (saved && active) {
        try { setReport((JSON.parse(saved) as { report: ResumeReport }).report); }
        catch { setError("The saved report could not be opened."); }
      }
    }
    void loadSessionAndReport();
    return () => { active = false; };
  }, [router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if ([...resumeFiles, ...jobFiles].reduce((sum, file) => sum + file.size, 0) > 4 * 1024 * 1024) { setError("Keep all attachments together under 4 MB."); return; }
    setLoading(true);
    const body = new FormData();
    resumeFiles.forEach((file) => body.append("resumeFiles", file));
    jobFiles.forEach((file) => body.append("jobFiles", file));
    body.append("jobText", jobText);
    try {
      const config = await fetch("/api/dev/guest/config", { cache: "no-store" }).then((response) => response.json() as Promise<{ enabled?: boolean }>);
      if (config.enabled === true) {
        const response = await fetch("/api/dev/guest/resume", { method: "POST", body });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not analyze the resume.");
        setGuestMode(true);
        setReport(data.report);
        return;
      }
      const { data: { session } } = await createBrowserSupabaseClient().auth.getSession();
      if (!session) { router.push("/login"); return; }
      const response = await fetch("/api/resume", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not analyze the resume.");
      setReport(data.report);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not analyze this resume.");
    } finally { setLoading(false); }
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-purple-50 to-pink-50 pb-16 pt-24">
      <div className="mx-auto max-w-3xl px-4">
        <h1 className="text-3xl font-bold text-purple-900">Resume–Job Description Analyzer</h1>
        <p className="mt-2 text-purple-800">Compares only the evidence in your documents. It does not make hiring decisions.</p>
        <p className="mt-1 text-sm text-purple-700">{guestMode ? "Development Guest Mode: this test is temporary and is not added to your account history." : "Selected text excerpts and the report are saved to your private history. Delete the history entry to remove them."}</p>
        <form onSubmit={submit} className="mt-6 space-y-4 rounded-xl bg-white p-6 shadow">
          <UploadDropzone label="Resume and supporting documents" files={resumeFiles} setFiles={setResumeFiles} accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv,.rtf,.odt,.ods,.odp" />
          <UploadDropzone label="Job description and requirements" files={jobFiles} setFiles={setJobFiles} accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv,.rtf,.odt,.ods,.odp" />
          <label className="block">Or paste job description<textarea value={jobText} onChange={(event) => setJobText(event.target.value)} className="mt-1 w-full rounded border p-2" rows={8} /></label>
          <p className="text-xs text-slate-500">Supported extraction: PDF, DOCX, XLSX, PPTX, TXT, CSV, RTF, ODT, ODS and ODP. Legacy DOC/XLS/PPT and image OCR are not enabled.</p>
          {error && <p role="alert" className="text-red-700">{error}</p>}
          <button disabled={loading} className="rounded bg-purple-700 px-5 py-2 text-white disabled:opacity-60">{loading ? "Analyzing evidence…" : "Analyze match"}</button>
        </form>
        {report && <ResumeReportDashboard report={report} />}
      </div>
    </main>
  );
}
