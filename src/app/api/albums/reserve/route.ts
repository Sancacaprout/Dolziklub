import { isAssistanceSameOrigin } from "@/lib/admin-assistance";
import { cleanText, consumeSearchQuota, searchDeezerAlbums } from "@/lib/music-server";
import { reserveAccess, reserveArtwork, reserveCatalog, resolveDeezerReserveAlbum } from "@/lib/personal-album-reserve.server";
import { deezerAlbumCover, parseAlbumLink, priorities, reserveMatch, type ReserveAlbum, type ReserveEntry } from "@/lib/personal-album-reserve";

export const dynamic = "force-dynamic";
const table = "personal_album_reserve";
const fields = "id,title,artist,release_year,canonical_id,deezer_id,spotify_id,cover,palette,priority,note";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
const idList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isId);
type StoredEntry = Omit<ReserveEntry, "status">;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const problem = (error: string, status = 400) => json({ error }, status);
const accessProblem = (status: 401 | 403 | 503) => problem({
  401: "Connecte-toi pour ouvrir ta réserve.",
  403: "Réserve privée inaccessible dans cette session.",
  503: "La réserve est momentanément indisponible.",
}[status], status);

function safeLocalCover(cover: string | null) {
  if (!cover?.startsWith("/covers/")) return null;
  try {
    const filename = decodeURIComponent(cover.slice("/covers/".length));
    return /^[^/\\?\x23]+\.(?:png|jpe?g|webp|gif)$/i.test(filename) ? `/covers/${encodeURIComponent(filename)}` : null;
  } catch { return null; }
}

function reserveView(row: StoredEntry, catalog: Awaited<ReturnType<typeof reserveCatalog>>): ReserveEntry {
  return {
    ...row,
    cover: deezerAlbumCover(row.cover) ?? safeLocalCover(row.cover),
    palette: row.palette.filter(color => /^#[0-9a-f]{6}$/i.test(color)),
    status: reserveMatch(row, catalog, row.canonical_id).status,
  };
}

export async function GET() {
  try {
    const access = await reserveAccess();
    if (access.status !== 200) return accessProblem(access.status);
    const { client, owner, username } = access;
    const entries: StoredEntry[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await client.from(table).select(fields).eq("owner_id", owner)
        .order("position").order("id").range(offset, offset + 499);
      if (error) return accessProblem(503);
      entries.push(...(data as StoredEntry[]));
      if (data.length < 500) break;
    }
    const catalog = entries.length ? await reserveCatalog(username) : [];
    return json({ entries: entries.map(entry => reserveView(entry, catalog)) });
  } catch {
    return accessProblem(503);
  }
}

export async function POST(request: Request) {
  if (!isAssistanceSameOrigin(request)) return problem("Requête refusée.", 403);
  try {
    const access = await reserveAccess();
    if (access.status !== 200) return accessProblem(access.status);
    const { client, owner, username } = access;
    const body = await request.json().catch(() => null);
    if (!body) return problem("Données invalides.");

    if (body.action === "search" || body.action === "resolve") {
      const title = cleanText(body.title, 200);
      const artist = cleanText(body.artist, 150);
      const link = typeof body.link === "string" ? parseAlbumLink(body.link) : null;
      if (body.action === "search" && !title && !artist) return problem("Saisis un titre ou un artiste.");
      if (body.action === "resolve" && link?.platform !== "deezer") return problem("Colle un lien Deezer d’album valide.");
      if (!await consumeSearchQuota(owner, "album")) return problem("Trop de recherches. Réessaie dans quelques minutes.", 429);
      try {
        if (link?.platform === "deezer") {
          const album = await resolveDeezerReserveAlbum(link.id);
          return json({ candidates: album ? [album] : [] });
        }
        const { candidates } = await searchDeezerAlbums(title, artist);
        return json({ candidates: candidates.map(album => ({
          title: album.title, artist: album.artist, release_year: album.releaseYear ?? null,
          cover: deezerAlbumCover(album.thumbnailUrl), deezer_id: album.resourceId, spotify_id: null,
        })) });
      } catch {
        return problem("Deezer est momentanément indisponible. Tu peux réessayer ou ajouter l’album à la main.", 503);
      }
    }

    if (body.action === "add") {
      const rawLink = cleanText(body.link, 1200);
      const link = rawLink ? parseAlbumLink(rawLink) : null;
      if (rawLink && !link) return problem("Utilise un lien Deezer ou Spotify d’album valide.");
      const manualDeezer = link?.platform === "deezer" ? link.id : null;
      let album: ReserveAlbum;
      if (body.deezerId) {
        if (typeof body.deezerId !== "string" || !/^[1-9]\d{0,15}$/.test(body.deezerId)) return problem("Album Deezer invalide.");
        if (!await consumeSearchQuota(owner, "album")) return problem("Trop de recherches. Réessaie dans quelques minutes.", 429);
        const resolved = await resolveDeezerReserveAlbum(body.deezerId).catch(() => null);
        if (!resolved) return problem("Impossible de confirmer cette édition Deezer. Tu peux l’ajouter à la main.", 503);
        album = { ...resolved, spotify_id: link?.platform === "spotify" ? link.id : null };
      } else {
        const title = cleanText(body.title, 200);
        const artist = cleanText(body.artist, 150);
        const year = body.year == null || body.year === "" ? null : Number(body.year);
        if (!title || !artist) return problem("Renseigne le titre et l’artiste.");
        if (year !== null && (!Number.isInteger(year) || year < 1000 || year > 9999)) return problem("Saisis une année à quatre chiffres.");
        album = {
          title, artist, release_year: year, cover: null, deezer_id: manualDeezer,
          spotify_id: link?.platform === "spotify" ? link.id : null,
        };
      }
      const catalog = await reserveCatalog(username);
      const { canonical } = reserveMatch(album, catalog);
      const artwork = await reserveArtwork(album, catalog);
      const { data, error } = await client.from(table).insert({
        ...album, ...artwork, canonical_id: canonical, owner_id: owner,
      }).select(fields).single();
      if (error?.code === "23505") return problem("Cet album est déjà dans ta réserve.", 409);
      if (error) return accessProblem(503);
      return json({ entry: reserveView(data as StoredEntry, catalog) }, 201);
    }

    if (body.action === "edit" && isId(body.id)) {
      if (typeof body.priority !== "string" || !Object.hasOwn(priorities, body.priority) ||
          typeof body.note !== "string" || body.note.length > 4000) return problem("Priorité ou note invalide.");
      const { data, error } = await client.from(table).update({
        priority: body.priority, note: body.note, updated_at: new Date().toISOString(),
      }).eq("owner_id", owner).eq("id", body.id).select("id").maybeSingle();
      if (error) return accessProblem(503);
      return data ? json({ saved: true }) : problem("Album introuvable dans ta réserve.", 404);
    }

    if (body.action === "remove" && isId(body.id)) {
      const { data, error } = await client.from(table).delete().eq("owner_id", owner)
        .eq("id", body.id).select("id").maybeSingle();
      if (error) return accessProblem(503);
      return data ? json({ removed: true }) : problem("Album introuvable dans ta réserve.", 404);
    }

    if (body.action === "reorder" && idList(body.before) && idList(body.after)) {
      const { data, error } = await client.rpc("reorder_personal_album_reserve", { p_before: body.before, p_after: body.after });
      if (error) return accessProblem(503);
      return data ? json({ saved: true }) : problem("L’ordre a changé sur un autre appareil. Actualise la réserve puis réessaie.", 409);
    }
    return problem("Action invalide.");
  } catch {
    return accessProblem(503);
  }
}
