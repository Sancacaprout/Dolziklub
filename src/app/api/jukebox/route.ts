import type { SupabaseClient } from "@supabase/supabase-js";
import { clubMemberAccess, sameOrigin } from "@/lib/club-email/server";
import { cleanText, consumeSearchQuota } from "@/lib/music-server";
import { lookupJukeboxTracks, resolveJukeboxLink, resolveJukeboxTrack } from "@/lib/jukebox-server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
const uuid = (value: unknown) => typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value) ? value : null;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const error = (message: string,status: number) => json({error:message},status);
const problem = "Le Jukebox est momentanément indisponible. Réessaie dans un instant.";

export async function GET(request: Request) {
  const access = await clubMemberAccess().catch(() => null);
  if (!access) return error("Connexion membre requise.",401);
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  if (id && !uuid(id)) return error("Morceau introuvable.",404);
  const p_admin = params.get("admin") === "1";
  const { data, error: failure } = id
    ? await access.client.rpc("jukebox_detail", { p_id:id,p_admin })
    : await access.client.rpc("jukebox_data", { p_admin });
  if (failure) return error(p_admin ? "Accès administrateur requis." : problem,p_admin ? 403 : 503);
  return data ? json(data) : error("Morceau introuvable.",404);
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return error("Requête refusée.",403);
  const access = await clubMemberAccess().catch(() => null);
  if (!access) return error("Connexion membre requise.",401);
  const form = await request.json().catch(() => null);
  const action = form?.action;
  const id = uuid(form?.id);
  const reason = cleanText(form?.reason,500);
  const note = cleanText(form?.note,600);
  try {
    if (action === "saveReview" || action === "deleteReview" || action === "moderate") {
      if (!id || (action === "moderate" && !uuid(form.verdict))) return error("Verdict introuvable.",404);
      const { error: failure } = await access.client.rpc("jukebox_verdict", {
        p_id:id, p_action:action === "saveReview" ? "save" : action === "deleteReview" ? "delete" : action,
        p_rating:typeof form.rating === "number" ? form.rating : null,
        p_comment:typeof form.comment === "string" ? form.comment.trim() : null,
        p_verdict:uuid(form.verdict),p_reason:reason,
      });
      return failure ? error(failure.code === "P0001" ? failure.message : problem,409) : json({ok:true});
    }
    const catalogue = action === "search" || action === "resolve" || action === "reserve" || action === "replace";
    if (catalogue && !await consumeSearchQuota(access.member,"track")) return error("Trop de recherches. Réessaie dans quelques minutes.",429);
    if (action === "search") {
      const query = cleanText(form.query,180);
      if (query.length < 3) return json({results:[]});
      if (/^https?:/i.test(query)) {
        const trackId = await resolveJukeboxLink(query);
        if (!trackId) return error("Colle le lien Deezer d’un morceau.",400);
        return json({results:[await resolveJukeboxTrack(trackId)]});
      }
      return json({results:await lookupJukeboxTracks(query)});
    }
    if (!["resolve","reserve","replace","note","cancel","withdraw","compact"].includes(action)) return error("Action inconnue.",400);
    if (!["resolve","reserve","compact"].includes(action) && !id) return error("Réservation introuvable.",404);
    const needsTrack = ["resolve","reserve","replace"].includes(action);
    if (needsTrack && (typeof form.trackId !== "number" || !Number.isSafeInteger(form.trackId) || form.trackId < 1)) {
      return error("Sélectionne un morceau Deezer.",400);
    }
    if (action === "reserve" && (typeof form.slot !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(form.slot))) {
      return error("Vérifie le créneau avant de réserver.",400);
    }
    const track = needsTrack ? await resolveJukeboxTrack(form.trackId) : null;
    if (action === "resolve") return json({track});
    const { data, error: failure } = await (getSupabaseAdmin() as SupabaseClient).rpc("jukebox_reservation", {
      p_actor:access.member,p_action:action,p_id:id,p_track:track,p_note:note,p_expected:action === "reserve" ? form.slot : null,p_reason:reason,
    });
    return failure ? error(failure.code === "P0001" ? failure.message : problem,409) : json({ok:true,id:data});
  } catch (reason) {
    if (reason instanceof Error && reason.message === "not_found") return error("Ce morceau n’est plus disponible dans Deezer.",404);
    return error(action === "search" || action === "resolve" || action === "reserve" || action === "replace"
      ? "La recherche Deezer est momentanément indisponible. Réessaie dans un instant." : problem,503);
  }
}
