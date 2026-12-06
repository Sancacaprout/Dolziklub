import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminAccess } from "@/lib/admin-access";
import { clubMemberAccess, sameOrigin } from "@/lib/club-email/server";
import { cleanText, consumeSearchQuota } from "@/lib/music-server";
import type { JukeboxData, JukeboxDetail } from "@/lib/jukebox";
import { jukeboxTestModeEnabled } from "@/lib/jukebox-test-mode";
import { enrichJukeboxAppearance, lookupJukeboxTracks, refreshJukeboxPreview, resolveJukeboxLink, resolveJukeboxTrack } from "@/lib/jukebox-server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
const uuid = (value: unknown) => typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value) ? value : null;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const error = (message: string,status: number) => json({error:message},status);
const problem = "Le Jukebox est momentanément indisponible. Réessaie dans un instant.";

function validTrackId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

async function previewResponse(trackId: unknown) {
  if (!validTrackId(trackId)) return error("Morceau introuvable.",400);
  try { return json(await refreshJukeboxPreview(trackId)); }
  catch (reason) {
    return reason instanceof Error && reason.message === "not_found"
      ? json({ preview:null, reason:"missing" })
      : error("L’extrait Deezer n’a pas pu être vérifié.",503);
  }
}

async function catalogueResponse(action: "search" | "resolve", form: { query?: unknown; trackId?: unknown }) {
  if (action === "resolve") {
    if (!validTrackId(form.trackId)) return error("Sélectionne un morceau Deezer.",400);
    return json({track:await resolveJukeboxTrack(form.trackId)});
  }
  const query = cleanText(form.query,180);
  if (query.length < 3) return json({results:[]});
  if (/^https?:/i.test(query)) {
    const trackId = await resolveJukeboxLink(query);
    if (!trackId) return error("Colle le lien Deezer d’un morceau.",400);
    return json({results:[await resolveJukeboxTrack(trackId)]});
  }
  return json({results:await lookupJukeboxTracks(query)});
}

function catalogueError(reason: unknown) {
  return reason instanceof Error && reason.message === "not_found"
    ? error("Ce morceau n’est plus disponible dans Deezer.",404)
    : error("La recherche Deezer est momentanément indisponible. Réessaie dans un instant.",503);
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (!jukeboxTestModeEnabled && params.get("test") === "1") return error("Le mode test du Jukebox est désactivé.",404);
  const access = await clubMemberAccess().catch(() => null);
  if (!access) return error("Connexion membre requise.",401);
  if (params.get("test") === "1") return error("Utilise la recherche du mode test.",405);
  const id = params.get("id");
  if (id && !uuid(id)) return error("Morceau introuvable.",404);
  const p_admin = params.get("admin") === "1";
  const { data, error: failure } = id
    ? await access.client.rpc("jukebox_detail", { p_id:id,p_admin })
    : await access.client.rpc("jukebox_data", { p_admin });
  if (failure) return error(p_admin ? "Accès administrateur requis." : problem,p_admin ? 403 : 503);
  if (!data) return error("Morceau introuvable.",404);
  if (id) {
    const detail = data as JukeboxDetail;
    if (!p_admin && Date.parse(detail.start) > Date.now() && !(params.get("edit") === "1" && detail.own)) {
      return error("Morceau introuvable.",404);
    }
    return detail.track ? json({ ...detail, track:await enrichJukeboxAppearance(detail.track) }) : json(detail);
  }
  const programme=data as JukeboxData;
  const active=programme.schedule.find(slot=>slot.status==="active")?.entry;
  if (!active?.track) return json(programme);
  const track=await enrichJukeboxAppearance(active.track);
  return json({
    ...programme,
    schedule:programme.schedule.map(slot=>slot.entry?.id===active.id ? { ...slot, entry:{ ...active, track } } : slot),
  });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return error("Requête refusée.",403);
  const form = await request.json().catch(() => null);
  const action = form?.action;
  if (new URL(request.url).searchParams.get("test") === "1") {
    if (!jukeboxTestModeEnabled) return error("Le mode test du Jukebox est désactivé.",404);
    const admin = await getAdminAccess();
    if (admin.status !== "admin") return error("Accès administrateur requis.",admin.status === "signed-out" ? 401 : 403);
    if (action === "preview") return previewResponse(form.trackId);
    if (action !== "search" && action !== "resolve") return error("Seule la recherche Deezer est disponible en mode test.",400);
    try { return await catalogueResponse(action,form); }
    catch (reason) { return catalogueError(reason); }
  }
  const access = await clubMemberAccess({ write: true }).catch(() => null);
  if (!access) return error("Connexion membre requise.",401);
  const id = uuid(form?.id);
  const reason = cleanText(form?.reason,500);
  const note = cleanText(form?.note,600);
  try {
    if (action === "seen") {
      if (!id) return error("Diffusion introuvable.",404);
      const { error: failure } = await access.client.rpc("jukebox_mark_broadcast_seen", { p_id: id });
      return failure ? error(problem,503) : json({ok:true});
    }
    if (action === "seenSunday") {
      const week = form.week;
      if (typeof week !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(week) ||
        new Date(week + "T00:00:00Z").toJSON()?.slice(0, 10) !== week) return error("Semaine invalide.",400);
      const { error: failure } = await access.client.rpc("jukebox_mark_sunday_seen", { p_week: week });
      return failure ? error(problem,503) : json({ok:true});
    }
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
    if (action === "preview") {
      if (!validTrackId(form.trackId)) return error("Morceau introuvable.",400);
      if (!await consumeSearchQuota(access.member,"track")) return error("Trop de recherches. Réessaie dans quelques minutes.",429);
      return previewResponse(form.trackId);
    }
    const catalogue = action === "search" || action === "resolve" || action === "reserve" || action === "replace";
    if (catalogue && !await consumeSearchQuota(access.member,"track")) return error("Trop de recherches. Réessaie dans quelques minutes.",429);
    if (action === "search" || action === "resolve") return await catalogueResponse(action,form);
    if (!["reserve","replace","note","cancel","withdraw","compact"].includes(action)) return error("Action inconnue.",400);
    if (!["reserve","compact"].includes(action) && !id) return error("Réservation introuvable.",404);
    const needsTrack = action === "reserve" || action === "replace";
    if (needsTrack && !validTrackId(form.trackId)) {
      return error("Sélectionne un morceau Deezer.",400);
    }
    if (action === "reserve" && (typeof form.slot !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(form.slot))) {
      return error("Vérifie le créneau avant de réserver.",400);
    }
    const track = needsTrack ? await resolveJukeboxTrack(form.trackId) : null;
    const { data, error: failure } = await (getSupabaseAdmin() as SupabaseClient).rpc("jukebox_reservation", {
      p_actor:access.member,p_action:action,p_id:id,p_track:track,p_note:note,p_expected:action === "reserve" ? form.slot : null,p_reason:reason,
    });
    return failure ? error(failure.code === "P0001" ? failure.message : problem,409) : json({ok:true,id:data});
  } catch (reason) {
    return action === "search" || action === "resolve" || action === "reserve" || action === "replace"
      ? catalogueError(reason) : error(problem,503);
  }
}
