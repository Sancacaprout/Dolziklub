import type { CSSProperties } from "react";

const standard = ["#EF4444", "#F97316", "#F59E0B", "#EAB308", "#84CC16", "#22C55E"]
  .map((color, score) => ({ score, color }));
const accessible = [
  { score: 0, color: "#B45309" },
  { score: 1, color: "#D97706" },
  { score: 2, color: "#FBBF24" },
  { score: 2.5, color: "#E5E7EB" },
  { score: 3, color: "#BFDBFE" },
  { score: 4, color: "#60A5FA" },
  { score: 5, color: "#1D4ED8" },
];
export const ratingPreviewScores = accessible.map(stop => stop.score);

export function ratingColor(rating: number | null | undefined, useAccessible = false) {
  if (typeof rating !== "number" || !Number.isFinite(rating)) return undefined;
  const value = Math.min(5, Math.max(0, rating));
  const palette = useAccessible ? accessible : standard;
  const upper = palette.findIndex(stop => stop.score >= value);
  const end = palette[upper];
  if (end.score === value) return end.color;
  const start = palette[upper - 1];
  const fraction = (value - start.score) / (end.score - start.score);
  return "#" + [1, 3, 5].map(offset => {
    const from = parseInt(start.color.slice(offset, offset + 2), 16);
    const to = parseInt(end.color.slice(offset, offset + 2), 16);
    return Math.round(from + (to - from) * fraction).toString(16).padStart(2, "0");
  }).join("").toUpperCase();
}

export function ratingLuminance(color: string) {
  return [1, 3, 5].reduce((sum, offset, channel) => {
    const value = parseInt(color.slice(offset, offset + 2), 16) / 255;
    const linear = value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    return sum + linear * [.2126, .7152, .0722][channel];
  }, 0);
}

export function ratingInk(tone: string) {
  const light = ratingLuminance(tone) + .05;
  return light / .05 >= 1.05 / light ? "#000000" : "#FFFFFF";
}

export function ratingStyle(rating: number | null | undefined, accessibleOnly = false) {
  const tone = ratingColor(rating);
  const alt = ratingColor(rating, true);
  if (!tone || !alt) return undefined;
  const tokens = {
    "--rating-default-tone": tone, "--rating-alt-tone": alt, "--rating-alt-ink": ratingInk(alt),
  };
  return (accessibleOnly ? tokens : {
    ...tokens, backgroundColor: "var(--rating-tone, var(--rating-default-tone))", color: "var(--rating-ink, #111)",
  }) as CSSProperties & typeof tokens;
}

export function applyRatingStyle(element: HTMLElement, rating: number | null | undefined) {
  const style = ratingStyle(rating);
  element.toggleAttribute("data-rating-paint", Boolean(style));
  element.style.setProperty("--rating-default-tone", style?.["--rating-default-tone"] ?? "");
  element.style.setProperty("--rating-alt-tone", style?.["--rating-alt-tone"] ?? "");
  element.style.setProperty("--rating-alt-ink", style?.["--rating-alt-ink"] ?? "");
  element.style.backgroundColor = style?.backgroundColor ?? "";
  element.style.color = style?.color ?? "";
}
