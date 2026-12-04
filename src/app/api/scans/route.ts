import { NextResponse } from "next/server";
import { publicError } from "@/lib/http/public-error";
import { requireAuthenticatedUser } from "@/lib/supabase/auth";
import { getSupabaseAdmin } from "@/lib/rag/supabase";
import { AuthenticationError } from "@/lib/supabase/auth";

/** Lists and deletes only rows owned by the verified Supabase user. */
export async function GET(request: Request) {
  try { const user = await requireAuthenticatedUser(request); const { data, error } = await getSupabaseAdmin().from("scan_jobs").select("id,job_type,status,result,error_message,created_at,updated_at").eq("user_id", user.id).order("created_at", { ascending: false }); if (error) throw error; return NextResponse.json({ scans: (data ?? []).map(scan => ({ ...scan, error_message: scan.error_message ? publicError(new Error(scan.error_message)) : null, result: scan.status === "completed" ? scan.result : null })) }); }
  catch (error) { return NextResponse.json({ error: publicError(error) }, { status: error instanceof AuthenticationError ? 401 : 500 }); }
}
export async function DELETE(request: Request) {
  try { const user = await requireAuthenticatedUser(request); const { id } = await request.json() as { id?: string }; if (!id) return NextResponse.json({ error: "Scan id is required." }, { status: 400 }); const { error } = await getSupabaseAdmin().from("scan_jobs").delete().eq("id", id).eq("user_id", user.id); if (error) throw error; return NextResponse.json({ deleted: true }); }
  catch (error) { return NextResponse.json({ error: publicError(error) }, { status: error instanceof AuthenticationError ? 401 : 500 }); }
}
