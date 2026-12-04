import type { NextRequest } from "next/server";
import { getAssistanceContext } from "@/lib/assistance-context";
import { EXTRA_LISTENING_PUBLIC_COLUMNS } from "@/lib/extra-listenings";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers });

const columns: Record<string, string> = {
  club_draws: "draw_number, participant_usernames, status, avoid_repeated_pairs, draw_type, global_proposer_username, created_at",
  archived_album_reviews: "album_id, review_title, review, rating, best_track, worst_track, is_modified",
  extra_listening_requests: EXTRA_LISTENING_PUBLIC_COLUMNS.replace(", message", ""),
  member_public_profiles: "id, username, avatar_path, bio, kouize, updated_at, profile_color, stat_colors, favorite_clip_youtube_id",
  profile_favorite_albums: "id,title,artist_name,cover_path,cover_source_url,display_order,participant_id",
  profile_favorite_tracks: "id,title,artist_name,cover_source_url,participant_id,display_order",
  profile_favorite_artists: "id,rank,artist_name,deezer_artist_id,deezer_url,image_path,image_url,participant_id",
};
const publicRpcs = new Set(["get_public_draw_reviews", "get_public_bonus_draw_reviews", "get_public_equipped_badges"]);
const projections: Record<string, string> = {
  "rpc/my_next_draw_participation": "participation",
  "member_album_reviews": "reviews",
  "club_draw_entries": "entries",
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const context = await getAssistanceContext();
  if (!context) return reply({ error: "Assistance terminée." }, 401);
  const params = request.nextUrl.searchParams;
  const source = params.get("source") ?? "";
  if (source === "session") return reply({ session: context.target.session });
  if (source === "extra_listening_requests" && params.get("select")?.split(",").some(column => column.trim() === "message")) {
    const data = await context.read("extra_listenings");
    return data === null ? reply({ error: "Assistance terminée." }, 401) : reply(data);
  }
  if (Object.hasOwn(projections, source)) {
    const data = await context.read(projections[source]);
    if (data === null) return reply({ error: "Assistance terminée." }, 401);
    if (source === "club_draw_entries" && params.get("album_title") === "not.is.null") {
      return reply(Array.isArray(data) ? data.filter(row => row.album_title !== null && row.album_artist !== null) : []);
    }
    return reply(data);
  }

  const endpoint = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!endpoint || !key) return reply({ error: "Lecture indisponible." }, 503);
  const incoming = new URLSearchParams(params);
  incoming.delete("source");
  const rpc = source.startsWith("rpc/") ? source.slice(4) : null;
  const target = new URL("/rest/v1/" + source, endpoint);
  if (rpc && publicRpcs.has(rpc)) {
    const participantId = incoming.get("p_participant_id");
    if (rpc === "get_public_equipped_badges" ? !participantId || !uuid.test(participantId) || incoming.size !== 1 : incoming.size !== 0) {
      return reply({ error: "Lecture non autorisée." }, 403);
    }
    if (participantId) target.searchParams.set("p_participant_id", participantId);
  } else {
    if (!Object.hasOwn(columns, source)) return reply({ error: "Lecture non autorisée." }, 403);
    const allowed = new Set(columns[source].split(",").map(value => value.trim()));
    const selected = incoming.get("select")?.split(",").map(value => value.trim()) ?? [];
    if (!selected.length || selected.some(value => !allowed.has(value))) return reply({ error: "Lecture non autorisée." }, 403);

    for (const [field, value] of incoming) {
      if (field === "select") continue;
      if (field === "order") {
        if (!value.split(",").every(item => /^(?:draw_number|position|updated_at|requested_at|rank|display_order)(?:\.(?:asc|desc))?$/.test(item))) {
          return reply({ error: "Tri non autorisé." }, 403);
        }
      } else if (!((field === "username" && /^(?:eq\.[\w-]{1,80}|in\.\([\w,-]{1,1000}\))$/.test(value)) ||
        (field === "participant_id" && value.startsWith("eq.") && uuid.test(value.slice(3))))) {
        return reply({ error: "Filtre non autorisé." }, 403);
      }
    }
    if (source === "club_draws") incoming.set("status", "in.(published,locked)");
    target.search = incoming.toString();
  }

  try {
    const upstream = await fetch(target, { method: "GET", headers: { apikey: key, authorization: "Bearer " + key,
      accept: "application/json", "content-type": "application/json" }, cache: "no-store",
      redirect: "error", signal: AbortSignal.timeout(6000) });
    return new Response(upstream.body, { status: upstream.status, headers: { ...headers, "Content-Type": "application/json" } });
  } catch {
    return reply({ error: "Lecture indisponible." }, 503);
  }
}
