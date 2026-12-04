"use client";

import { reviewDraftFields } from "@/lib/review-drafts";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const fields = "review_title,review,rating,best_track,worst_track,updated_at";
export type DraftReviewRow = Parameters<typeof reviewDraftFields>[0] & { updated_at?: string; is_modified?: boolean };

export async function readDraftReview(table: "member_album_reviews" | "archived_album_reviews" | "bonus_album_reviews",
  column: "album_id" | "entry_id" | "archive_album_id", id: string, owner?: string) {
  let query = getSupabaseBrowserClient().from(table)
    .select(table === "archived_album_reviews" ? fields + ",is_modified" : fields).eq(column, id);
  if (owner && table !== "archived_album_reviews") query = query.eq("member_id", owner);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data as DraftReviewRow | null;
}

export const draftReviewVersion = (review: DraftReviewRow | null | undefined) => review?.updated_at ?? "";
