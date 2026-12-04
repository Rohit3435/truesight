"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

/** The shared account menu follows Supabase session changes, including logout. */
export function AccountNav() {
  const [signedIn, setSignedIn] = useState(false);
  const router = useRouter();

  useEffect(() => {
    let active = true;
    try {
      const client = createBrowserSupabaseClient();
      void client.auth.getSession().then(({ data }) => {
        if (active) setSignedIn(Boolean(data.session));
      });
      const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
        if (active) setSignedIn(Boolean(session));
      });
      return () => { active = false; listener.subscription.unsubscribe(); };
    } catch {
      return () => { active = false; };
    }
  }, []);

  if (!signedIn) return null;

  async function signOut() {
    await createBrowserSupabaseClient().auth.signOut();
    sessionStorage.removeItem("socialReport");
    sessionStorage.removeItem("resumeReport");
    sessionStorage.removeItem("scanData");
    router.push("/login");
    router.refresh();
  }

  return (
    <nav aria-label="Account" className="fixed right-4 top-3 z-50 flex items-center gap-3 rounded-lg border border-purple-200 bg-white/95 px-4 py-2 text-sm shadow-sm">
      <Link href="/history" className="text-purple-800 hover:underline">History</Link>
      <Link href="/resume-analyzer" className="text-purple-800 hover:underline">Resume analyzer</Link>
      <button onClick={signOut} className="text-purple-800 hover:underline">Sign out</button>
    </nav>
  );
}
