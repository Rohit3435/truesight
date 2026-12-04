import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requireServerValue, serverEnv } from "@/lib/config/env";

/** Service-role access stays on the server; user_id is always passed into SQL filters. */
export function getSupabaseAdmin() {
  return createClient(requireServerValue(serverEnv.supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL"), requireServerValue(serverEnv.supabaseServiceRoleKey, "SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
}
