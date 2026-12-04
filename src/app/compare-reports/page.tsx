"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
export default function CompareReportsPage() {
  const router = useRouter();
  useEffect(() => { router.replace("/results"); }, [router]);
  return <main className="min-h-screen bg-purple-50 px-4 pt-24 text-center text-purple-900">Opening your reports…</main>;
}
