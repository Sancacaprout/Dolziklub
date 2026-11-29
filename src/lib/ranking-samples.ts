import { getMemberStats } from "./statistics";
import { normalizeMusicText } from "./music-matching";
import type { Album } from "@/types/album";

export const minimumRankingSample = 5;
const albumKey = (album: Album) =>
  normalizeMusicText(album.title) && normalizeMusicText(album.artist)
    ? `${normalizeMusicText(album.title)}|${normalizeMusicText(album.artist)}`
    : null;
const validRating = (rating: number | null): rating is number =>
  typeof rating === "number" && Number.isFinite(rating) && rating >= 0 && rating <= 5;

function observations(albums: Album[], includeUnrated = false) {
  const unique = new Map<string, Album>();
  for (const album of albums) {
    const key = albumKey(album);
    if (!key || album.drawStatus === "draft" || (!includeUnrated && !validRating(album.rating))) continue;
    const previous = unique.get(key);
    if (!previous || (!validRating(previous.rating) && validRating(album.rating))) unique.set(key, album);
  }
  return [...unique.values()];
}

export function distinctRankingCatalog(albums: Album[]) {
  return observations(albums, true);
}

export function memberRankingSample(albums: Album[], slug: string) {
  const { proposed, listened } = getMemberStats(albums, slug);
  const proposals = observations(proposed, true);
  const given = observations(listened);
  const received = observations(proposed);
  return {
    proposed: proposals.length,
    listened: given.length,
    givenCount: given.length,
    givenSum: given.reduce((sum, album) => sum + (album.rating ?? 0), 0),
    receivedCount: received.length,
    receivedSum: received.reduce((sum, album) => sum + (album.rating ?? 0), 0),
  };
}
