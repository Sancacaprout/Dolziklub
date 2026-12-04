import type { CSSProperties } from "react";

const palette = ["#EF4444", "#F97316", "#F59E0B", "#EAB308", "#84CC16", "#22C55E"];

export function ratingColor(rating: number | null | undefined) {
  if (typeof rating !== "number" || !Number.isFinite(rating)) return undefined;
  const value = Math.min(5, Math.max(0, rating));
  const lower = Math.floor(value);
  const fraction = value - lower;
  if (!fraction) return palette[lower];
  const from = palette[lower];
  const to = palette[lower + 1];
  return "#" + [1, 3, 5].map(offset => {
    const start = parseInt(from.slice(offset, offset + 2), 16);
    const end = parseInt(to.slice(offset, offset + 2), 16);
    return Math.round(start + (end - start) * fraction).toString(16).padStart(2, "0");
  }).join("").toUpperCase();
}

export function ratingStyle(rating: number | null | undefined): CSSProperties | undefined {
  const tone = ratingColor(rating);
  if (!tone) return undefined;
  return { "--rating-tone": tone, backgroundColor: "var(--rating-tone)", color: "var(--rating-ink, #111)" } as CSSProperties;
}
