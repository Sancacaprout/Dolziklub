import { assistanceAllowsWrites } from "@/lib/admin-assistance";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const ownerIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function GET() {
  const response = (ownerId: string | null) =>
    Response.json({ ownerId }, { headers: { "Cache-Control": "private, no-store" } });
  const ownerId = process.env.DOL_RATING_ACCESSIBILITY_OWNER_ID?.trim().toLowerCase();
  if (!ownerId || !ownerIdPattern.test(ownerId)) return response(null);
  try {
    const client = await createSupabaseServerClient();
    if (!client) return response(null);
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user || user.is_anonymous || user.id !== ownerId) return response(null);
    return response(await assistanceAllowsWrites(client) ? user.id : null);
  } catch {
    return response(null);
  }
}
