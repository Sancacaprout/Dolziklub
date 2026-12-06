import { getPublicJukeboxData } from "@/lib/jukebox-server";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  if (new URL(request.url).search) return Response.json({ error: "Seule la diffusion en cours est publique." }, { status: 400, headers });
  try {
    return Response.json(await getPublicJukeboxData(), { headers });
  } catch {
    return Response.json({ error: "La diffusion est momentanément indisponible." }, { status: 503, headers });
  }
}
