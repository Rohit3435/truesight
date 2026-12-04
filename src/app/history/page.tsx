"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type Scan = {
  id: string;
  job_type: "social" | "resume";
  status: "pending" | "running" | "completed" | "failed";
  result: unknown;
  error_message: string | null;
  created_at: string;
};

/** Loads only the signed-in user's jobs; the API independently verifies ownership. */
export default function HistoryPage() {
  const [scans, setScans] = useState<Scan[]>([]);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    let active = true;
    async function loadHistory() {
      try {
        const { data: { session } } = await createBrowserSupabaseClient().auth.getSession();
        if (!session) { router.push("/login"); return; }
        const response = await fetch("/api/scans", { headers: { Authorization: `Bearer ${session.access_token}` } });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load history.");
        if (active) setScans(data.scans);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load history.");
      }
    }
    void loadHistory();
    return () => { active = false; };
  }, [router]);

  async function deleteScan(id: string) {
    try {
      const { data: { session } } = await createBrowserSupabaseClient().auth.getSession();
      if (!session) { router.push("/login"); return; }
      const response = await fetch("/api/scans", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) throw new Error("Could not delete this analysis.");
      setScans((current) => current.filter((scan) => scan.id !== id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete this analysis.");
    }
  }

  function openScan(scan: Scan) {
    if (scan.job_type === "resume") {
      sessionStorage.setItem("resumeReport", JSON.stringify(scan.result));
      router.push("/resume-analyzer");
    } else {
      sessionStorage.removeItem("guestScanData");
      sessionStorage.setItem("scanData", JSON.stringify({ jobId: scan.id }));
      sessionStorage.setItem("socialReport", JSON.stringify(scan.result));
      router.push("/results");
    }
  }

  function resumeScan(scan: Scan) {
    sessionStorage.setItem("scanData", JSON.stringify({ jobId: scan.id }));
    router.push("/scanning");
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-purple-50 to-pink-50 pt-24">
      <div className="mx-auto max-w-4xl px-4">
        <h1 className="text-3xl font-bold text-purple-900">Previous analyses</h1>
        {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
        <div className="mt-6 space-y-3">
          {scans.map((scan) => (
            <article className="flex items-center gap-4 rounded-lg bg-white p-5 shadow" key={scan.id}>
              <div className="flex-1">
                <p className="font-bold capitalize">{scan.job_type} · {scan.status}</p>
                <p className="text-sm text-gray-600">{new Date(scan.created_at).toLocaleString()}</p>
                {scan.error_message && <p className="text-sm text-red-700">{scan.error_message}</p>}
              </div>
              {scan.status === "completed" && <button className="text-purple-700 underline" onClick={() => openScan(scan)}>Open</button>}
              {(scan.status === "pending" || scan.status === "running") && scan.job_type === "social" && <button className="text-purple-700 underline" onClick={() => resumeScan(scan)}>Resume</button>}
              <button className="text-red-700" onClick={() => deleteScan(scan.id)}>Delete</button>
            </article>
          ))}
          {!scans.length && !error && <p className="text-purple-800">No analyses yet. <Link href="/scan" className="underline">Start a scan</Link></p>}
        </div>
      </div>
    </main>
  );
}
