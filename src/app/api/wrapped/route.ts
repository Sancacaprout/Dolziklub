import { wrappedAudio } from "@/lib/wrapped-audio";
import { getAdminAccess } from "@/lib/admin-access";
import { clubMemberAccess, sameOrigin } from "@/lib/club-email/server";
import { validWrappedEdition, wrappedCalendar, wrappedEnabled } from "@/lib/wrapped-calendar";
import { ensureWrapped, previewWrapped, readWrapped, repairWrapped, validWrappedMember, wrappedPrivateHeaders,
  wrappedTheme, writeWrappedPreference } from "@/lib/wrapped-server";
import { wrappedChapters, type WrappedPersonal } from "@/lib/wrapped-statistics";

export const dynamic = "force-dynamic";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:wrappedPrivateHeaders});

export async function GET(request:Request) {
  const params=new URL(request.url).searchParams;
  const year=Number(params.get("edition"));
  if (!validWrappedEdition(year)) return reply({state:"error"},404);
  const calendar=wrappedCalendar(year);
  const view=params.get("view")==="collective"?"collective":"personal";
  const owner=params.get("member");
  const audio=params.get("audio")==="1";
  if (owner!==null&&!validWrappedMember(owner)) return reply({state:"error"},404);
  try {
    if (params.get("preview")==="1") {
      const admin=await getAdminAccess();
      if (admin.status!=="admin") return reply({state:"error"},404);
      const snapshot=await previewWrapped(year,admin.actorId,owner??admin.actorId,view);
      if (audio) return snapshot?.data?reply({tracks:await wrappedAudio(snapshot.data)}):reply({tracks:[]},404);
      return snapshot?.data?reply({state:"ready",calendar,snapshot,preview:true,theme:await wrappedTheme(snapshot.data)}):reply({state:"empty",calendar});
    }
    if (!wrappedEnabled()) return reply({state:"error"},404);
    const access=await clubMemberAccess();
    if (!access) return reply({state:"error"},401);
    if (calendar.phase==="locked"||calendar.phase==="countdown") return reply({state:"locked",calendar});
    await ensureWrapped(year);
    const snapshot=await readWrapped(year,access.member,owner??access.member,view);
    if (!snapshot?.data&&owner&&owner!==access.member) return reply({state:"error"},404);
    if (audio) return snapshot?.data?reply({tracks:await wrappedAudio(snapshot.data)}):reply({tracks:[]},404);
    return reply({state:snapshot?.data?"ready":"empty",calendar,snapshot,theme:await wrappedTheme(snapshot?.data)});
  } catch { return reply({state:"error"},503); }
}

export async function POST(request:Request) {
  if (!sameOrigin(request)||!wrappedEnabled()) return reply({state:"error"},404);
  const form=await request.json().catch(()=>null);
  if (typeof form?.edition!=="number"||!validWrappedEdition(form.edition)) return reply({state:"error"},400);
  const edition=form.edition;
  try {
    if (form.action==="repair") {
      const admin=await getAdminAccess();
      if (admin.status!=="admin") return reply({state:"error"},404);
      const reason=typeof form.reason==="string"?form.reason.trim():"";
      if (reason.length<3||reason.length>400) return reply({state:"error"},400);
      return await repairWrapped(edition,admin.actorId,reason)?reply({ok:true}):reply({state:"error"},409);
    }
    const access=await clubMemberAccess();
    if (!access) return reply({state:"error"},401);
    if (form.action==="share"&&typeof form.shared==="boolean") {
      await writeWrappedPreference(edition,access.member,{shared:form.shared});
    } else if (form.action==="opened") {
      await writeWrappedPreference(edition,access.member,{opened:true});
    } else if (form.action==="chapter"&&wrappedChapters.some(chapter=>chapter===form.chapter)) {
      const snapshot=await readWrapped(edition,access.member,access.member,"personal");
      if (!(snapshot?.data as WrappedPersonal|null)?.chapters.includes(form.chapter)) return reply({state:"error"},409);
      if (snapshot?.progress?.chapter!==form.chapter) await writeWrappedPreference(edition,access.member,{chapter:form.chapter});
    } else return reply({state:"error"},400);
    return reply({ok:true});
  } catch { return reply({state:"error"},503); }
}
