"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import "@/app/memes/meme-dialog.css";
import type { Meme } from "@/types/meme";
import { getMemberDisplayName } from "@/data/members";
import { ImageUploadField } from "@/components/image-upload-field";
import { MemeCommentCount, notifyMemeChanged } from "@/components/meme-comment-count";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";

type MemePost = { id: string; image_path: string; caption: string | null; created_by: string; created_at: string };
type MemberReaction = { meme_id: string; user_id?: string; value: number; author_name: string | null };
type GuestReaction = { meme_id: string; visitor_id: string; value: number };
type MemeComment = { id: string; meme_id: string; author_id: string; body: string; created_at: string; is_anonymous: boolean; author_name: string | null };
type MemeAuthor = { id: string; username: string };
type DisplayedMeme = Meme & { caption?: string | null; postId?: string; imagePath?: string; createdBy?: string; createdByName?: string };

const permittedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const maxUploadSize = 5 * 1024 * 1024;
const visitorStorageKey = "dol-ziklub-meme-visitor";

function getVisitorId() {
  const existing = localStorage.getItem(visitorStorageKey);
  if (existing) return existing;
  const id = crypto.randomUUID();
  localStorage.setItem(visitorStorageKey, id);
  return id;
}

function guestVoterName(visitorId: string) {
  return `Visiteur #${visitorId.slice(0, 4).toUpperCase()}`;
}

function ThumbIcon({ down = false }: { down?: boolean }) {
  const path = "M7 10v12H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h3m0 0 4-8h3a2 2 0 0 1 2 2v5h3a3 3 0 0 1 2.88 3.88l-2 7A3 3 0 0 1 17 22H7";
  return <svg className={`meme-thumb meme-thumb--${down ? "down" : "up"}`} viewBox="0 0 24 24" aria-hidden="true"><path d={path} transform={down ? "rotate(180 12 12)" : undefined} /></svg>;
}

function ReactionButtons({ likes, dislikes, ownReaction, onReact, compact = false }: { likes: number; dislikes: number; ownReaction?: number; onReact: (value: 1 | -1) => void; compact?: boolean }) {
  return <div className={compact ? "meme-reactions meme-reactions--compact" : "meme-reactions"}>
    <button className={`meme-reaction-button meme-reaction-button--like ${ownReaction === 1 ? "active" : ""}`} onClick={() => onReact(1)} aria-pressed={ownReaction === 1}><ThumbIcon /><span>J’aime</span><b>{likes}</b></button>
    <button className={`meme-reaction-button meme-reaction-button--dislike ${ownReaction === -1 ? "active" : ""}`} onClick={() => onReact(-1)} aria-pressed={ownReaction === -1}><ThumbIcon down /><span>Bof</span><b>{dislikes}</b></button>
  </div>;
}

function VoterList({ likeVoters, dislikeVoters, compact = false }: { likeVoters: string[]; dislikeVoters: string[]; compact?: boolean }) {
  if (!likeVoters.length && !dislikeVoters.length) return null;
  return <div className={`meme-voter-list ${compact ? "meme-voter-list--compact" : ""}`} aria-label="Votes enregistrés">
    {likeVoters.length > 0 && <p><ThumbIcon /><span>J’aime</span><b>{likeVoters.join(" · ")}</b></p>}
    {dislikeVoters.length > 0 && <p><ThumbIcon down /><span>Bof</span><b>{dislikeVoters.join(" · ")}</b></p>}
  </div>;
}

function MemeAuthorCredit({ username }: { username: string }) {
  return <p className="meme-author"><span className="meme-author__label">Créé par</span>
    <Link href={`/membres/${encodeURIComponent(username)}`}><strong>{getMemberDisplayName(username)}</strong><small>@{username}</small></Link>
  </p>;
}

export function MemeGallery({ memes, initialId, openComments }: { memes: Meme[]; initialId?: string; openComments?: boolean }) {
  const configured = isSupabaseConfigured();
  const [memberId, setMemberId] = useState<string | null>(null);
  const [visitorId, setVisitorId] = useState<string | null>(null);
  const [uploadedMemes, setUploadedMemes] = useState<MemePost[]>([]);
  const [memeAuthors, setMemeAuthors] = useState<Record<string, string>>({});
  const [memberReactions, setMemberReactions] = useState<MemberReaction[]>([]);
  const [guestReactions, setGuestReactions] = useState<GuestReaction[]>([]);
  const [comments, setComments] = useState<MemeComment[]>([]);
  const [activeId, setActiveId] = useState<string | null>(initialId ?? null);
  const [focusComments, setFocusComments] = useState(Boolean(openComments));
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [memeFile, setMemeFile] = useState<File | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const commentText = activeId ? drafts[activeId] ?? "" : "";
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const pressedBackdrop = useRef(false);
  const [isAnonymous, setIsAnonymous] = useState(true);

  const displayedMemes = useMemo<DisplayedMeme[]>(() => {
    if (!configured) return memes;
    const remote = uploadedMemes.map((post) => {
      const { data } = getSupabaseBrowserClient().storage.from("meme-uploads").getPublicUrl(post.image_path);
      return {
        id: `upload-${post.id}`,
        title: "Mème du Dol Ziklub",
        src: data.publicUrl,
        alt: post.caption || "Mème ajouté par un membre du Dol Ziklub",
        caption: post.caption,
        postId: post.id,
        imagePath: post.image_path,
        createdBy: post.created_by,
        createdByName: memeAuthors[post.created_by],
      };
    });
    return [...remote, ...memes];
  }, [configured, memeAuthors, memes, uploadedMemes]);

  const activeMeme = displayedMemes.find((meme) => meme.id === activeId) ?? null;
  const hasActiveMeme = Boolean(activeMeme);
  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!hasActiveMeme || !panel) return;
    const previous = opener.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    const x = window.scrollX;
    const y = window.scrollY;
    const pathname = window.location.pathname;
    root.style.overflow = "hidden";
    panel.showModal();
    return () => {
      if (panel.open) panel.close();
      root.style.overflow = previousOverflow;
      if (window.location.pathname === pathname) {
        if (previous?.isConnected) previous.focus({ preventScroll: true });
        window.scrollTo({ left: x, top: y, behavior: "instant" });
      }
    };
  }, [hasActiveMeme]);

  const openMeme = (id: string, trigger: HTMLElement, comments = false) => {
    opener.current = trigger;
    pressedBackdrop.current = false;
    setActiveId(id);
    setFocusComments(comments);
    setMessage("");
  };

  const outsideDialog = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target !== event.currentTarget) return false;
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  };

  const commentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const comment of comments) counts.set(comment.meme_id, (counts.get(comment.meme_id) ?? 0) + 1);
    return counts;
  }, [comments]);
  useEffect(() => {
    if (!focusComments || !activeMeme) return;
    const frame = requestAnimationFrame(() => {
      const comments = document.getElementById("meme-dialog-comments");
      comments?.focus({ preventScroll: true });
      comments?.scrollIntoView({ block: "nearest" });
      setFocusComments(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [activeMeme, focusComments]);
  const reactionSummary = (memeId: string) => {
    const reactions = [...memberReactions, ...guestReactions].filter((reaction) => reaction.meme_id === memeId);
    const voters = (value: 1 | -1) => reactions.filter((reaction) => reaction.value === value).map((reaction) => "visitor_id" in reaction ? guestVoterName(reaction.visitor_id) : reaction.author_name || "Membre du club");
    return {
      likes: voters(1).length,
      dislikes: voters(-1).length,
      likeVoters: voters(1),
      dislikeVoters: voters(-1),
      own: memberId
        ? memberReactions.find((reaction) => reaction.meme_id === memeId && reaction.user_id === memberId)?.value
        : guestReactions.find((reaction) => reaction.meme_id === memeId && reaction.visitor_id === visitorId)?.value,
    };
  };

  const loadUploadedMemes = useCallback(async () => {
    if (!configured) return;
    const { data, error } = await getSupabaseBrowserClient().from("meme_posts").select("id, image_path, caption, created_by, created_at").order("created_at", { ascending: false });
    if (error) return;
    const posts = (data ?? []) as MemePost[];
    setUploadedMemes(posts);
    const authorIds = [...new Set(posts.map((post) => post.created_by))];
    if (!authorIds.length) { setMemeAuthors({}); return; }
    const { data: authors } = await getSupabaseBrowserClient().from("member_public_profiles").select("id, username").in("id", authorIds);
    setMemeAuthors(Object.fromEntries(((authors ?? []) as MemeAuthor[]).map((author) => [author.id, author.username])));
  }, [configured]);

  const loadSocial = useCallback(async () => {
    if (!configured) return;
    const supabase = getSupabaseBrowserClient();
    const memberColumns = memberId ? "meme_id, user_id, value, author_name" : "meme_id, value, author_name";
    const [memberResult, guestResult, commentResult] = await Promise.all([
      supabase.from("meme_reactions").select(memberColumns),
      supabase.from("meme_guest_reactions").select("meme_id, visitor_id, value"),
      supabase.from("meme_comments").select("id, meme_id, author_id, body, created_at, is_anonymous, author_name").order("created_at", { ascending: true }),
    ]);
    if (!memberResult.error) setMemberReactions((memberResult.data ?? []) as MemberReaction[]);
    if (!guestResult.error) setGuestReactions((guestResult.data ?? []) as GuestReaction[]);
    if (!commentResult.error) setComments((commentResult.data ?? []) as MemeComment[]);
  }, [configured, memberId]);

  useEffect(() => { const timer = setTimeout(() => setVisitorId(getVisitorId()), 0); return () => clearTimeout(timer); }, []);
  useEffect(() => { const timer = setTimeout(() => void loadUploadedMemes(), 0); return () => clearTimeout(timer); }, [loadUploadedMemes]);
  useEffect(() => {
    if (!configured) return;
    const supabase = getSupabaseBrowserClient();
    const syncMember = async () => { const { data } = await supabase.auth.getUser(); setMemberId(data.user?.id ?? null); };
    void syncMember();
    const { data: listener } = supabase.auth.onAuthStateChange(() => void syncMember());
    return () => listener.subscription.unsubscribe();
  }, [configured]);
  useEffect(() => { const timer = setTimeout(() => void loadSocial(), 0); return () => clearTimeout(timer); }, [loadSocial]);

  const reactToMeme = async (memeId: string, value: 1 | -1) => {
    if (!configured) return;
    const supabase = getSupabaseBrowserClient();
    const summary = reactionSummary(memeId);
    const identity = memberId ?? visitorId ?? getVisitorId();
    if (!visitorId && !memberId) setVisitorId(identity);
    const table = memberId ? "meme_reactions" : "meme_guest_reactions";
    const identityColumn = memberId ? "user_id" : "visitor_id";
    const existing = summary.own;
    const result = existing === value
      ? await supabase.from(table).delete().eq("meme_id", memeId).eq(identityColumn, identity)
      : await supabase.from(table).upsert({ meme_id: memeId, [identityColumn]: identity, value, updated_at: new Date().toISOString() }, { onConflict: `meme_id,${identityColumn}` });
    if (result.error) setMessage("La réaction n'a pas pu être enregistrée.");
    else { setMessage(""); await loadSocial(); }
  };

  const addComment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!memberId || !activeMeme || !commentText.trim()) return;
    const { error } = await getSupabaseBrowserClient().from("meme_comments").insert({ meme_id: activeMeme.id, author_id: memberId, body: commentText.trim(), is_anonymous: isAnonymous });
    if (error) setMessage("Le commentaire n'a pas pu être ajouté.");
    else { setDrafts(current => ({...current, [activeMeme.id]: ""})); setMessage(""); notifyMemeChanged(); await loadSocial(); }
  };

  const deleteComment = async (commentId: string) => {
    if (!memberId || !window.confirm("Supprimer ce commentaire ?")) return;
    setDeletingId(commentId);
    const { error } = await getSupabaseBrowserClient().from("meme_comments").delete().eq("id", commentId);
    if (error) setMessage("Le commentaire n'a pas pu être supprimé.");
    else { setMessage("Commentaire supprimé."); notifyMemeChanged(); await loadSocial(); }
    setDeletingId(null);
  };

  const deleteMeme = async (meme: DisplayedMeme) => {
    if (!memberId || !meme.postId || meme.createdBy !== memberId) return;
    if (!window.confirm("Supprimer ce mème et tous ses commentaires ? Cette action est définitive.")) return;
    setDeletingId(meme.postId);
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.from("meme_posts").delete().eq("id", meme.postId);
    if (error) setMessage("Le mème n'a pas pu être supprimé.");
    else {
      if (meme.imagePath) await supabase.storage.from("meme-uploads").remove([meme.imagePath]);
      setActiveId(null);
      setMessage("Mème et commentaires supprimés.");
      notifyMemeChanged();
      await Promise.all([loadUploadedMemes(), loadSocial()]);
    }
    setDeletingId(null);
  };

  const uploadMeme = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!memberId) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const file = formData.get("meme") as File | null;
    const caption = (formData.get("caption") as string | null)?.trim() || null;
    if (!file || file.size === 0) { setMessage("Choisis une image à ajouter."); return; }
    if (!permittedImageTypes.has(file.type) || file.size > maxUploadSize) { setMessage("Choisis une image JPG, PNG, WebP ou GIF de 5 Mo maximum."); return; }
    setUploading(true); setMessage("");
    const extension = file.name.split(".").pop()?.toLowerCase() || "png";
    const path = `${memberId}/${crypto.randomUUID()}.${extension}`;
    const supabase = getSupabaseBrowserClient();
    try {
      const { error: storageError } = await supabase.storage.from("meme-uploads").upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
      if (storageError) throw storageError;
      const { error: postError } = await supabase.from("meme_posts").insert({ image_path: path, caption, created_by: memberId });
      if (postError) { await supabase.storage.from("meme-uploads").remove([path]); throw postError; }
      form.reset(); setMemeFile(null); setIsUploadOpen(false); setMessage("Mème ajouté au musée."); notifyMemeChanged(); await loadUploadedMemes();
    } catch { setMessage("L'ajout du mème n'a pas abouti. Réessaie dans un instant."); }
    finally { setUploading(false); }
  };

  const activeComments = activeMeme ? comments.filter((comment) => comment.meme_id === activeMeme.id) : [];
  const mayDeleteActiveMeme = Boolean(activeMeme?.postId && activeMeme.createdBy === memberId);

  return <section className="meme-gallery-section">
    <div className="meme-gallery-actions">
      <a className="button meme-create-button" href="https://imgflip.com/memetemplates" target="_blank" rel="noopener noreferrer">Créer un mème</a>
      {memberId ? <button className="button meme-add-button" disabled={uploading} onClick={() => setIsUploadOpen((open) => !open)}>{isUploadOpen ? "Fermer l'ajout" : "Ajouter un mème ↗"}</button> : <Link className="button meme-add-button" href="/connexion">Connexion pour ajouter ↗</Link>}
    </div>
    {isUploadOpen && <form className="meme-upload" onSubmit={uploadMeme}>
      <ImageUploadField
        id="meme-upload-file"
        name="meme"
        label="Image du mème"
        buttonLabel="Choisir un mème"
        accept="image/jpeg,image/png,image/webp,image/gif"
        allowedTypes={["image/jpeg", "image/png", "image/webp", "image/gif"]}
        maxSizeBytes={maxUploadSize}
        helpText="JPG, PNG, WebP ou GIF · 5 Mo maximum."
        validationMessage="Choisis une image JPG, PNG, WebP ou GIF de 5 Mo maximum."
        file={memeFile}
        onFileChange={setMemeFile}
        previewAlt="Aperçu du mème à publier"
        required
        disabled={uploading}
        loading={uploading}
      />
      <label>Texte facultatif<textarea name="caption" maxLength={280} placeholder="Une légende pour le musée…" /></label>
      <button className="button" type="submit" disabled={uploading}>{uploading ? "Ajout en cours…" : "Publier le mème"}</button>
      {message && <p className="meme-message" role="status">{message}</p>}
    </form>}
    {message && !isUploadOpen && !activeMeme && <p className="meme-message" role="status">{message}</p>}
    <div className="meme-grid">
      {displayedMemes.map((meme) => {
        const summary = reactionSummary(meme.id);
        return <div className="meme-tile" key={meme.id}>
          <button className="meme-tile__image" onClick={(event) => openMeme(meme.id, event.currentTarget)} aria-label={meme.title}><Image src={meme.src} alt={meme.alt} width={600} height={600} sizes="(max-width: 700px) 100vw, 33vw" /></button>
          <div className="meme-tile__details">
            {meme.createdByName && <MemeAuthorCredit username={meme.createdByName} />}
            <div className="meme-tile__actions">
              <ReactionButtons compact likes={summary.likes} dislikes={summary.dislikes} ownReaction={summary.own} onReact={(value) => void reactToMeme(meme.id, value)} />
              <button type="button" className="meme-comment-count" onClick={(event) => openMeme(meme.id, event.currentTarget, true)}>
                <MemeCommentCount count={commentCounts.get(meme.id) ?? 0} />
              </button>
            </div>
            <VoterList compact likeVoters={summary.likeVoters} dislikeVoters={summary.dislikeVoters} />
          </div>
        </div>;
      })}
    </div>
    {activeMeme && (() => {
      const summary = reactionSummary(activeMeme.id);
      return <dialog ref={dialog} className="meme-detail" aria-labelledby="meme-detail-title"
        onCancel={event => { event.preventDefault(); setActiveId(null); }}
        onMouseDown={event => { pressedBackdrop.current = outsideDialog(event); }}
        onClick={event => {
          if (pressedBackdrop.current && outsideDialog(event) && !commentText && !deletingId) setActiveId(null);
          pressedBackdrop.current = false;
        }}>
        <header className="meme-detail__header">
          <h2 id="meme-detail-title">{activeMeme.title}</h2>
          <button type="button" className="meme-detail__close" aria-label="Fermer le mème" onClick={() => setActiveId(null)}>×</button>
        </header>
        <div className="meme-detail__body">
          <Image className="meme-detail__media" src={activeMeme.src} alt={activeMeme.alt} width={1200} height={900} sizes="(max-width: 800px) 94vw, 736px" />
          {message && <p className="meme-message" role="status">{message}</p>}
          {activeMeme.createdByName && <MemeAuthorCredit username={activeMeme.createdByName} />}
          {activeMeme.caption && <p className="meme-caption">“ {activeMeme.caption} ”</p>}
          <div className="meme-social">
            {mayDeleteActiveMeme && <button type="button" className="meme-delete-button" onClick={() => void deleteMeme(activeMeme)} disabled={deletingId === activeMeme.postId}>{deletingId === activeMeme.postId ? "Suppression…" : "Supprimer ce mème"}</button>}
            <ReactionButtons likes={summary.likes} dislikes={summary.dislikes} ownReaction={summary.own} onReact={(value) => void reactToMeme(activeMeme.id, value)} />
            <VoterList likeVoters={summary.likeVoters} dislikeVoters={summary.dislikeVoters} />
            <section id="meme-dialog-comments" tabIndex={-1} aria-label="Commentaires">
            <h2><MemeCommentCount count={activeComments.length} /></h2>
            {memberId ? <form className="meme-comment-form" onSubmit={addComment}>
              <label>Ajouter un mot au dossier<textarea value={commentText} onChange={(event) => { const value = event.target.value; setDrafts(current => ({...current, [activeMeme.id]: value})); }} maxLength={280} placeholder="Ton commentaire, en une phrase bien sentie…" required /></label>
              <label className="meme-anonymous-control"><input type="checkbox" checked={isAnonymous} onChange={(event) => setIsAnonymous(event.target.checked)} />Mode anonyme</label>
              <button className="button" type="submit">Publier</button>
            </form> : <p className="meme-login-prompt"><Link href="/connexion">Connecte-toi</Link> pour laisser un commentaire.</p>}
            {activeComments.length > 0 && <ul className="meme-comments">
              {activeComments.map((comment) => <li className="meme-comment" key={comment.id}>
                <div><b>{comment.is_anonymous ? "Anonyme" : comment.author_name ?? "Membre du club"}</b>
                  <p>{comment.body}</p></div>
                {comment.author_id === memberId && <button className="meme-comment__delete" onClick={() => void deleteComment(comment.id)} disabled={deletingId === comment.id}>{deletingId === comment.id ? "Suppression…" : "Supprimer"}</button>}
              </li>)}
            </ul>}
            </section>
          </div>
        </div>
      </dialog>;
    })()}
  </section>;
}
