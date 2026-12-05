import type { ReactNode } from "react";
import { ratingStyle } from "@/lib/rating-color";

type Rating = number | null | undefined;

export function RatingValue({ rating, children, scope }: { rating: Rating; children: ReactNode; scope: "tableur" | "preview" }) {
  const style = ratingStyle(rating);
  if (!style) return <>{children}</>;
  return <span data-rating-paint={scope} className="rating-value" style={style}>{children}</span>;
}

function ScoreBadge({ rating, tableur = false }: { rating: Rating; tableur?: boolean }) {
  if (typeof rating !== "number" || !Number.isFinite(rating)) {
    return <span className="rating rating--pending sheet-pending">EN ATTENTE</span>;
  }
  return <span className="rating" data-rating-paint={tableur ? "tableur" : undefined}
    style={tableur ? ratingStyle(rating) : undefined} aria-label={`Note ${rating} sur 5`}>
    {rating.toFixed(1).replace(".", ",")} <small>/ 5</small>
  </span>;
}

export function RatingDisplay({ rating }: { rating: Rating }) {
  return <ScoreBadge rating={rating} />;
}

export function TableurRating({ rating }: { rating: Rating }) {
  return <ScoreBadge rating={rating} tableur />;
}
