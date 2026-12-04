"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, AlertCircle, CheckCircle, XCircle } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { PlatformIcon } from "@/components/platform-icon";
type Job = { platform: "instagram" | "linkedin" | "x"; status: string };

export default function ScanningPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [message, setMessage] = useState("Collecting public profile information.");
  const [error, setError] = useState("");
  const router = useRouter();
  useEffect(() => {
    const guestSaved = sessionStorage.getItem("guestScanData");
    const saved = guestSaved ?? sessionStorage.getItem("scanData");
    let cancelled = false, timer: number | undefined, failures = 0;
    const started = Date.now();
    const poll = async () => {
      try {
        if (!saved) throw new Error("No analysis was started. Please return to the scan form.");
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (!guestSaved) {
          const { data: { session } } = await createBrowserSupabaseClient().auth.getSession();
          if (!session) throw new Error("Please sign in again to continue.");
          headers.Authorization = "Bearer " + session.access_token;
        }
        const response = await fetch(guestSaved ? "/api/dev/guest/social/status" : "/api/social/status", { method: "POST", headers, body: saved });
        const result = await response.json();
        if (cancelled) return;
        if (!response.ok && [429, 500, 502, 503, 504].includes(response.status) && ++failures <= 2) {
          setMessage("Analysis is temporarily busy. Your progress has been saved.");
          timer = window.setTimeout(poll, Math.max(1000, Number(result.retryAfterMs) || 2000 * failures));
          return;
        }
        if (!response.ok || result.status === "failed") throw new Error(result.error || "Your report could not be completed. Please try again shortly.");
        failures = 0;
        if (result.jobs) setJobs(result.jobs);
        if (result.status === "complete") {
          sessionStorage.setItem("socialReport", JSON.stringify(result));
          router.replace("/results");
          return;
        }
        setMessage(result.message || "Analyzing available information.");
        if (Date.now() - started > 15 * 60_000) throw new Error("This analysis is taking longer than expected. Return to the scan form to resume using saved information.");
        timer = window.setTimeout(poll, Math.min(60000, Math.max(500, Number(result.retryAfterMs) || (result.stage === "analyzing" ? 500 : 2500))));
      } catch (reason) { if (!cancelled) setError(reason instanceof Error ? reason.message : "Please try again shortly."); }
    };
    void poll();
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [router]);
  return <main className="min-h-screen bg-purple-50 px-4 pb-16 pt-24"><div className="mx-auto max-w-2xl">
    <h1 className="text-center text-3xl font-bold text-purple-950">{error ? "Analysis could not complete" : "Preparing your report"}</h1>
    <p className="mt-3 text-center text-slate-600">Matching profiles share one report. Other profiles are analyzed separately.</p>
    {error ? <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-white p-6 text-red-800"><AlertCircle className="mb-3" />{error}<Link href="/scan" className="mt-4 block underline">Return to scan</Link></div> : <div role="status" className="mt-8 space-y-5 rounded-2xl bg-white p-6 shadow-sm">
      <p className="flex items-center gap-3 text-purple-900"><Loader2 className="shrink-0 animate-spin" />{message}</p>
      {jobs.map(job => <div key={job.platform} className="flex items-center gap-3 border-t pt-4">{job.status === "ready" ? <CheckCircle className="text-green-600" /> : job.status === "failed" ? <XCircle className="text-amber-600" /> : <Loader2 className="animate-spin text-purple-600" />}<PlatformIcon platform={job.platform} /><span className="capitalize">{job.platform === "x" ? "X / Twitter" : job.platform}</span><span className="ml-auto text-sm text-slate-500">{job.status === "ready" ? "Information collected" : job.status === "failed" ? "Temporarily unavailable" : "Collecting"}</span></div>)}
    </div>}
  </div></main>;
}
