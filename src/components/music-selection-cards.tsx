"use client";
/* eslint-disable @next/next/no-img-element */

import { type FormEvent, useState } from "react";
import { AlbumLookup } from "@/components/music-assist";
import { ImageUploadField } from "@/components/image-upload-field";
import { type MusicCandidate } from "@/lib/music-matching";
import { ReviewDraftNotice, useReviewDraft, useReviewDraftMember } from "@/components/review-drafts";
import { draftReviewVersion, readDraftReview } from "@/lib/review-draft-read";
import { reviewDraftFields, type DraftTarget } from "@/lib/review-drafts";
import { youtubeMusicSearchUrl } from "@/lib/youtube-music";

export type AssistedEntry = {
  id: string;
  album_title: string | null;
  album_artist: string | null;
  cover_path: string | null;
  cover_source_url?: string | null;
  youtube_music_url?: string | null;
};
export type AssistedReview = {
  updated_at?: string;
  review_title: string | null;
  review: string;
  rating: number;
  best_track: string | null;
  worst_track: string | null;
};
export type AssistedProposalPayload = {
  entryId: string;
  title: string;
  artist: string;
  file: File | null;
  match?: MusicCandidate | null;
};
export type AssistedReviewPayload = {
  entryId: string;
  reviewTitle?: string;
  review: string;
  rating: number;
  bestTrack: string;
  worstTrack: string;
  bestMatch?: MusicCandidate | null;
  worstMatch?: MusicCandidate | null;
  onPublished?: () => void;
};

const ratings = Array.from({ length: 11 }, (_, index) => index / 2);

function isFilled(entry: AssistedEntry) {
  return Boolean(entry.album_title?.trim() && entry.album_artist?.trim());
}

export function ProposalAssistantCard({
  entry,
  coverUrl,
  saving,
  onSave,
  onDelete,
  submitLabel,
}: {
  entry: AssistedEntry;
  coverUrl: string | null;
  saving: boolean;
  onSave: (payload: AssistedProposalPayload) => void;
  onDelete: (entryId: string) => void;
  submitLabel?: string;
}) {
  const [title, setTitle] = useState(entry.album_title ?? "");
  const [artist, setArtist] = useState(entry.album_artist ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [match, setMatch] = useState<MusicCandidate | null | undefined>(
    undefined,
  );

  const filled = isFilled(entry);
  const previewCover = match?.thumbnailUrl ?? coverUrl;
  const previewTitle = match?.title ?? (filled ? entry.album_title : null);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    onSave({ entryId: entry.id, title, artist, file, match });
  };
  return (
    <article className="review-card proposal-card">
      <div className="review-card__album">
        {previewCover ? (
          <img
            src={previewCover}
            alt={`Pochette de ${entry.album_title ?? "l’album"}`}
            width={220}
            height={220}
          />
        ) : (
          <span className="proposal-card__placeholder">POCHETTE</span>
        )}
        <span className="eyebrow">
          {filled ? "PROPOSITION MODIFIABLE" : "À PROPOSER"}
        </span>
        <h3>{previewTitle ?? "Tes choix, ton disque."}</h3>
        <p>
          {filled
            ? "Tu peux corriger ou retirer cet album tant que son écoute n’a pas reçu de verdict."
            : "Écris le titre : les suggestions t’aident à choisir la bonne fiche."}
        </p>
      </div>
      <form className="review-form" onSubmit={submit}>
        <label>
          <span>Titre de l’album</span>
          <input
            required
            maxLength={180}
            value={title}
            disabled={saving}
            onChange={(event) => {
              setTitle(event.target.value);
              setMatch(undefined);
            }}
            placeholder="Ex. Currents"
          />
        </label>
        <AlbumLookup
          title={title}
          artist={artist}
          selected={match ?? null}
          disabled={saving}
          onSelect={(candidate) => {
            setMatch(candidate);
            if (candidate) {
              setTitle(candidate.title);
              setArtist(candidate.artist);
            }
          }}
        />
        <label>
          <span>Artiste</span>
          <input
            required
            maxLength={180}
            value={artist}
            disabled={saving}
            onChange={(event) => {
              setArtist(event.target.value);
              setMatch(undefined);
            }}
            placeholder="Nom de l’artiste"
          />
        </label>
        <ImageUploadField
          id={`proposal-cover-${entry.id}`}
          className="proposal-cover-field"
          label="Pochette manuelle (facultative)"
          buttonLabel="Choisir une pochette"
          accept="image/jpeg,image/png,image/webp"
          allowedTypes={["image/jpeg", "image/png", "image/webp"]}
          maxSizeBytes={5 * 1024 * 1024}
          helpText="JPG, PNG ou WebP · 5 Mo maximum."
          validationMessage="Choisis une image JPG, PNG ou WebP de 5 Mo maximum."
          file={file}
          onFileChange={setFile}
          previewAlt="Aperçu de la pochette manuelle"
          disabled={saving}
          loading={saving}
        />
        {match?.id && (
          <p className="music-confirmation">
            Résultat choisi : <b>{match.title}</b> — {match.artist}.
          </p>
        )}
        <div className="proposal-actions">
          <button type="submit" className="button" disabled={saving}>
            {saving
              ? "Enregistrement…"
              : submitLabel
                ? submitLabel
                : filled
                ? "Modifier mon album"
                : "Confirmer l’album"}
          </button>
          {filled && (
            <button
              type="button"
              className="sheet-entry-action sheet-entry-action--delete"
              disabled={saving}
              onClick={() => {
                if (confirm("Retirer cet album de ta proposition ?"))
                  onDelete(entry.id);
              }}
            >
              Supprimer l’album
            </button>
          )}
        </div>
      </form>
    </article>
  );
}

export function ReviewAssistantCard({
  entry,
  existing,
  coverUrl,
  saving,
  onSave,
  onReset,
  draftTarget,
  draftCheck,
  draftVersion,
}: {
  entry: AssistedEntry;
  existing?: AssistedReview;
  coverUrl: string | null;
  saving: boolean;
  onSave: (payload: AssistedReviewPayload) => void;
  onReset: (entryId: string) => void;
  draftTarget?: DraftTarget;
  draftVersion?: string;
  draftCheck?: () => Promise<{ fields: ReturnType<typeof reviewDraftFields>; version?: string }>;
}) {
  const owner = useReviewDraftMember();
  const checkDraw = owner && (draftTarget?.family === "classic" || draftTarget?.family === "global")
    ? async () => {
      const current = await readDraftReview("member_album_reviews", "album_id", entry.id, owner);
      return { fields: reviewDraftFields(current ?? undefined), version: draftReviewVersion(current) };
    } : undefined;
  const draft = useReviewDraft({ target: draftTarget ?? null, mode: existing ? "edit" : "new",
    fields: reviewDraftFields(existing), version: draftVersion ?? draftReviewVersion(existing), check: draftCheck ?? checkDraw });
  const { reviewTitle, review, rating, bestTrack, worstTrack } = draft.fields;



  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submission = await draft.prepare();
    if (submission) onSave({ entryId: entry.id, ...submission.fields, rating: Number(submission.fields.rating), onPublished: submission.onPublished });
  };
  const reset = () => {
    if (
      !confirm(
        "Réinitialiser ce verdict ? L’avis, la note et les morceaux seront retirés du tirage.",
      )
    )
      return;
    onReset(entry.id);
  };
  const albumHref =
    entry.youtube_music_url ??
    youtubeMusicSearchUrl(entry.album_artist, entry.album_title);
  return (
    <article className="review-card">
      <div className="review-card__album">
        <span className="eyebrow">
          {existing ? "VERDICT ENREGISTRÉ" : "À RENDRE"}
        </span>
        <h3>
          <a
            href={albumHref}
            target="_blank"
            rel="noopener noreferrer"
            title="Ouvrir l’album dans YouTube Music"
          >
            {entry.album_title}
            <span aria-hidden="true"> ↗</span>
          </a>
        </h3>
        <p>{entry.album_artist}</p>
        {coverUrl && (
          <img
            src={coverUrl}
            alt={`Pochette de ${entry.album_title ?? "l’album"}`}
            width={220}
            height={220}
          />
        )}
      </div>
      <form className="review-form" onSubmit={submit} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) draft.flush();
      }}>
        <label>
          <span>Titre de ton avis</span>
          <input
            required
            maxLength={160}
            value={reviewTitle}
            disabled={!draft.ready || saving}
            onChange={(event) => draft.update("reviewTitle", event.target.value)}
            placeholder="Ex. Une écoute qui monte en puissance."
          />
        </label>
        <label className="review-form__opinion">
          <span>Ton avis</span>
          <textarea
            required
            maxLength={2000}
            value={review}
            disabled={!draft.ready || saving}
            onChange={(event) => draft.update("review", event.target.value)}
            placeholder="Ton verdict, sans filtre."
          />
        </label>
        <label className="review-form__rating">
          <span>Ta note</span>
          <select
            required
            value={rating}
            disabled={!draft.ready || saving}
            onChange={(event) => draft.update("rating", event.target.value)}
          >
            <option value="" disabled>Choisir une note</option>
            {ratings.map((choice) => (
              <option key={choice} value={choice}>
                {String(choice).replace(".", ",")} / 5
              </option>
            ))}
          </select>
        </label>
        <div className="review-form__tracks">
          <label>
            <span>Best track</span>
            <input
              maxLength={160}
              value={bestTrack}
              disabled={!draft.ready || saving}
              onChange={(event) => draft.update("bestTrack", event.target.value)}
              placeholder="Ton meilleur morceau"
            />
          </label>
          <label>
            <span>Worst track</span>
            <input
              maxLength={160}
              value={worstTrack}
              disabled={!draft.ready || saving}
              onChange={(event) => draft.update("worstTrack", event.target.value)}
              placeholder="Le morceau le moins convaincant"
            />
          </label>
        </div>
        <div className="review-form__actions">
          <button type="submit" className="button" disabled={saving || !draft.ready || draft.status === "conflict" || draft.status === "changed"}>
            {saving
              ? "Enregistrement…"
              : existing
                ? "Mettre à jour mon verdict"
                : "Enregistrer mon verdict"}
          </button>
          {existing && (
            <button
              type="button"
              className="sheet-entry-action review-form__reset"
              disabled={saving}
              onClick={reset}
            >
              Réinitialiser l’avis
            </button>
          )}
        </div>
        {!saving && <ReviewDraftNotice draft={draft} />}
      </form>
    </article>
  );
}
