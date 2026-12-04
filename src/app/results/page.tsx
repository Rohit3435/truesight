"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReportDashboard } from "@/components/intelligence/report-dashboard";
import { intelligenceReportSchema, PROFILE_SUMMARY_VERSION } from "@/lib/analysis/intelligence-schema";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import type { GroupReport } from "@/lib/analysis/social-groups";
import type { Evidence, SocialReport } from "@/types/analysis";

type Bundle = { reports?: GroupReport[]; report?: unknown; evidence?: Evidence[]; partial?: boolean; identityStatus?: string };
export default function ResultsPage() {
  const [reports, setReports] = useState<GroupReport[]>([]);
  const [selected, setSelected] = useState(0);
  const [legacy, setLegacy] = useState<SocialReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const config = await fetch("/api/dev/guest/config", { cache: "no-store" }).then(response => response.json()).catch(() => ({ enabled: false }));
        if (!config.enabled) {
          const { data: { session } } = await createBrowserSupabaseClient().auth.getSession();
          if (!session) { router.replace("/login"); return; }
        }
        const raw = sessionStorage.getItem("socialReport");
        if (!raw) return;
        const bundle = JSON.parse(raw) as Bundle;
        if (bundle.report && typeof bundle.report === "object" && "summary" in bundle.report && !bundle.reports) {
          if (active) setLegacy(bundle.report as SocialReport);
          return;
        }
        const groups = bundle.reports ?? [{ report: bundle.report, evidence: bundle.evidence ?? [], identityStatus: bundle.identityStatus === "probable" ? "probable" : "separate", platforms: [], partial: bundle.partial }];
        const parsed = groups.map(group => {
          const report = intelligenceReportSchema.parse(group.report);
          const ids = new Set(group.evidence.map(item => item.id));
          if (report.evidenceCoverage.categories.some(category => category.evidenceIds.some(id => !ids.has(id)))) throw new Error("This saved report is incomplete. Please reopen it from your history.");
          return { ...group, report, platforms: [...new Set(group.evidence.map(item => item.platform))], partial: bundle.partial || group.partial } as GroupReport;
        });
        // Verify identity isolation again when reading browser/history records.
        if (parsed.some(group => group.report.summaryVersion !== PROFILE_SUMMARY_VERSION) && (sessionStorage.getItem("guestScanData") || sessionStorage.getItem("scanData"))) {
          router.replace("/scanning");
          return;
        }
        if (active) setReports(parsed);
      } catch { if (active) setError("This report could not be opened. Please reopen it from your history or try again."); }
      finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [router]);
  if (loading) return <main role="status" className="min-h-screen bg-purple-50 pt-28 text-center text-purple-900">Opening your report…</main>;
  if (legacy) return <main className="min-h-screen bg-purple-50 px-5 pb-12 pt-24"><div className="mx-auto max-w-4xl"><h1 className="text-2xl font-bold">Previous public evidence report</h1><p className="mt-4">{legacy.summary}</p>{legacy.findings.map((finding, index) => <article key={index} className="mt-4 rounded-xl bg-white p-5"><h2 className="font-semibold">{finding.title}</h2><p>{finding.assessment}</p></article>)}<Link href="/scan" className="mt-5 inline-block text-purple-700 underline">New analysis</Link></div></main>;
  if (!reports.length) return <main className="min-h-screen bg-purple-50 px-5 pt-28 text-center"><h1 className="text-2xl font-bold text-purple-950">No completed analysis</h1><p role="alert" className="mt-3">{error || "Start a scan to view your evidence-backed report."}</p><Link href="/scan" className="mt-5 inline-block rounded-xl bg-purple-700 px-5 py-3 text-white">Start analysis</Link></main>;
  const current = reports[selected] ?? reports[0];
  return <>
    <section className="bg-purple-50 px-4 pt-24 text-purple-950"><div className="mx-auto max-w-7xl">
      {reports.length > 1 && <><h1 className="text-xl font-semibold">Your profile reports</h1><p className="mt-2 text-sm text-slate-600">These identity groups are analyzed independently. Their evidence is not combined.</p><div role="tablist" aria-label="Profile reports" className="mt-4 flex flex-wrap gap-2">{reports.map((group, index) => <button key={group.platforms.join(",")} role="tab" id={`report-tab-${index}`} aria-controls="selected-report" aria-selected={selected === index} onClick={() => setSelected(index)} className={`rounded-xl border px-4 py-3 text-sm capitalize ${selected === index ? "border-purple-700 bg-purple-700 text-white" : "border-purple-200 bg-white text-purple-800"}`}>{group.report.profileOverview.profiles[0]?.name || group.report.profileOverview.profiles[0]?.username || group.platforms.join(" + ")} · {group.platforms.join(" + ")}</button>)}</div></>}
      {current.platforms.length > 1 && <p role="status" className="mt-4 rounded-xl border border-purple-200 bg-white p-4 text-sm">Probable shared identity based on matching profile information. This association has not been independently verified.</p>}
    </div></section>
    <div role="tabpanel" id="selected-report" aria-labelledby={`report-tab-${selected}`}><ReportDashboard key={selected} report={current.report} evidence={current.evidence} partial={current.partial} /></div>
  </>;
}
