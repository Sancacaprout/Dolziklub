"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BadgeArt } from "@/components/badge-art";
import { badgeCategoryLabels, type BadgeCategory, type BadgeRarity } from "@/lib/badges/types";

type BadgeDetails = {
  name: string;
  imagePath: string | null;
  description: string;
  narrative?: string | null;
  rarity: BadgeRarity;
  category?: BadgeCategory | null;
  unlockedAt?: string | null;
};

const rarityLabels: Record<BadgeRarity, string> = {
  common: "Commun",
  uncommon: "Peu commun",
  rare: "Rare",
  legendary: "Légendaire",
};
const badgeDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });

export function BadgeDetailButton({
  badge, className, children,
}: { badge: BadgeDetails; className: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const narrativeId = useId();

  useLayoutEffect(() => {
    if (open && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      closeButton.current?.focus({ preventScroll: true });
    }
  }, [open]);

  return <>
    <button ref={trigger} type="button" className={className} aria-label={`Voir la fiche du badge ${badge.name}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      {children}
    </button>
    {open && createPortal(
      <dialog
        ref={dialog}
        className="badge-detail"
        aria-labelledby={titleId}
        aria-describedby={badge.narrative ? narrativeId : undefined}
        onClose={() => {
          setOpen(false);
          trigger.current?.focus({ preventScroll: true });
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        onKeyDown={(event) => {
          if (event.key === "Tab") {
            event.preventDefault();
            closeButton.current?.focus();
          }
        }}
      >
        <div className="badge-detail__panel">
          <button ref={closeButton} className="badge-detail__close" type="button" onClick={() => dialog.current?.close()}>Fermer</button>
          <BadgeArt imagePath={badge.imagePath} name={badge.name} rarity={badge.rarity} size={384} />
          <div className="badge-detail__copy">
            <h2 id={titleId}>{badge.name}</h2>
            {badge.narrative ? <p id={narrativeId}>{badge.narrative}</p> : null}
            <dl>
              {badge.description ? <div><dt>Condition de déblocage</dt><dd>{badge.description}</dd></div> : null}
              {badge.unlockedAt ? <div><dt>Obtenu le</dt><dd><time dateTime={badge.unlockedAt}>{badgeDate.format(new Date(badge.unlockedAt))}</time></dd></div> : null}
              <div><dt>Rareté</dt><dd>{rarityLabels[badge.rarity]}</dd></div>
              {badge.category ? <div><dt>Catégorie</dt><dd>{badgeCategoryLabels[badge.category]}</dd></div> : null}
            </dl>
          </div>
        </div>
      </dialog>,
      document.body,
    )}
  </>;
}
