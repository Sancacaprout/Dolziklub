import type { ReactNode } from "react";
import { ratingStyle } from "@/lib/rating-color";

export function RatingValue({ rating, children, accessibleOnly = false }: { rating: number | null | undefined; children: ReactNode; accessibleOnly?: boolean }) {
  const style = ratingStyle(rating, accessibleOnly);
  return style ? <span data-rating-paint={accessibleOnly ? "accessible-only" : ""} className={accessibleOnly ? undefined : "rating-value"} style={style}>{children}</span> : <>{children}</>;
}

export function RatingDisplay({ rating }: { rating: number | null | undefined }) {
  const style = ratingStyle(rating);
  if (rating == null || !style) return <span className="rating rating--pending sheet-pending">EN ATTENTE</span>;
  return <span className="rating" data-rating-paint="" style={style} aria-label={`Note ${rating} sur 5`}>
    {rating.toFixed(1).replace(".", ",")} <small>/ 5</small>
  </span>;
}
