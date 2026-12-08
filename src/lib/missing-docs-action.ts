"use server";
import { requireAdmin } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { totalMissingDocs } from "@/lib/missing-docs";

/** Called by the admin sidebar to show the red counter beside "Documents". */
export async function getMissingDocsCount(): Promise<number> {
  await requireAdmin();
  const sb = await supabaseServer();
  return totalMissingDocs(sb);
}