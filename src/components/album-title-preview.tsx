"use client";

import Image from "next/image";
import { AlbumContextLink } from "@/components/album-context-link";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

type AlbumPreview = {
  title: string;
  artist: string | null;
  cover: string | null;
  label: string;
};
type ActivePreview = AlbumPreview & { id: string; anchor: HTMLAnchorElement };
type MousePoint = { x: number; y: number };

const quietAfterScroll = 120;
const edge = 12;

const PreviewControls = createContext<{
  focus: (preview: ActivePreview) => void;
  hover: (preview: ActivePreview, event: PointerEvent<HTMLAnchorElement>) => void;
  close: (anchor?: HTMLAnchorElement) => void;
  dismiss: () => void;
} | null>(null);

export function AlbumPreviewProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActivePreview | null>(null);
  const card = useRef<HTMLSpanElement>(null);
  const pointer = useRef<MousePoint | null>(null);
  const pointerMoved = useRef(false);
  const suspended = useRef<{ point: MousePoint | null; until: number } | null>({ point: null, until: 0 });

  const close = useCallback((anchor?: HTMLAnchorElement) => {
    setActive(current => !anchor || current?.anchor === anchor ? null : current);
  }, []);

  const suspend = useCallback((until: number) => {
    suspended.current = { point: pointer.current, until };
    close();
  }, [close]);

  useEffect(() => {
    const remember = (event: globalThis.PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const previous = pointer.current;
      pointerMoved.current = previous
        ? previous.x !== event.clientX || previous.y !== event.clientY
        : Boolean(event.movementX || event.movementY);
      pointer.current = { x: event.clientX, y: event.clientY };
    };
    const stopForScroll = () => suspend(performance.now() + quietAfterScroll);
    const stopOnWheel = (event: WheelEvent) => {
      if (event.deltaX === 0 && event.deltaY === 0) return;
      pointer.current = { x: event.clientX, y: event.clientY };
      stopForScroll();
    };
    const dismiss = () => suspend(0);

    window.addEventListener("pointermove", remember, { capture: true, passive: true });
    window.addEventListener("wheel", stopOnWheel, { capture: true, passive: true });
    window.addEventListener("scroll", stopForScroll, { capture: true, passive: true });
    window.addEventListener("resize", dismiss);
    window.addEventListener("pagehide", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      window.removeEventListener("pointermove", remember, true);
      window.removeEventListener("wheel", stopOnWheel, true);
      window.removeEventListener("scroll", stopForScroll, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("pagehide", dismiss);
      window.removeEventListener("blur", dismiss);
    };
  }, [suspend]);

  const open = useCallback((preview: ActivePreview) => {
    if (window.innerWidth <= 700 || !preview.anchor.isConnected) return;
    setActive(current => current?.anchor === preview.anchor ? current : preview);
  }, []);

  const controls = useMemo(() => ({
    close,
    dismiss: () => suspend(0),
    focus: (preview: ActivePreview) => {
      if (preview.anchor.matches(":focus-visible")) open(preview);
    },
    hover: (preview: ActivePreview, event: PointerEvent<HTMLAnchorElement>) => {
      if (event.pointerType !== "mouse" || !pointerMoved.current) return;
      const blocked = suspended.current;
      if (blocked) {
        const { point, until } = blocked;
        if (performance.now() < until) return;
        if (point ? point.x === event.clientX && point.y === event.clientY : !event.movementX && !event.movementY) return;
        suspended.current = null;
      }
      open(preview);
    },
  }), [close, open, suspend]);

  useLayoutEffect(() => {
    const panel = card.current;
    if (!panel || !active) return;
    const rect = active.anchor.getBoundingClientRect();
    const observer = new ResizeObserver(() => {
      if (!active.anchor.getClientRects().length) close(active.anchor);
    });
    observer.observe(active.anchor);
    const viewport = document.documentElement;
    const { offsetWidth: width, offsetHeight: height } = panel;
    const left = Math.max(edge, Math.min(rect.left, viewport.clientWidth - width - edge));
    const below = rect.bottom + edge;
    const above = rect.top - edge - height;
    const fitsBelow = below + height <= viewport.clientHeight - edge;
    const moreRoomBelow = viewport.clientHeight - rect.bottom > rect.top;
    const top = fitsBelow || (above < edge && moreRoomBelow) ? below : above;
    panel.style.left = left + "px";
    panel.style.top = Math.max(edge, Math.min(top, viewport.clientHeight - height - edge)) + "px";
    return () => observer.disconnect();
  }, [active, close]);

  return <PreviewControls.Provider value={controls}>
    {children}
    {active && createPortal(
      <span key={active.id} ref={card} aria-hidden="true" className="album-title-preview">
        <span className="album-title-preview__cover">
          {active.cover ? <Image unoptimized src={active.cover} alt="" width={280} height={280} /> : <span>DOL<br />ZIKLUB</span>}
        </span>
        <span className="album-title-preview__copy">
          <small>{active.label}</small>
          <strong>{active.title}</strong>
          {active.artist && <em>{active.artist}</em>}
        </span>
      </span>, document.body
    )}
  </PreviewControls.Provider>;
}

export function AlbumTitlePreview({
  href, title, artist, cover, label, thumbnail, returnAnchor,
}: AlbumPreview & { href: string; thumbnail?: boolean; returnAnchor?: string }) {
  const controls = useContext(PreviewControls);
  const id = useId();
  const anchor = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    const element = anchor.current;
    return () => { if (element) controls?.close(element); };
  }, [controls, href, title, artist, cover, label]);

  const preview = (element: HTMLAnchorElement) => ({ id, anchor: element, title, artist, cover, label });

  return (
    <AlbumContextLink
      className="sheet-album-title-link sheet-album-title-link--preview"
      href={href}
      returnAnchor={returnAnchor}
      ref={anchor}
      onClick={event => {
        controls?.dismiss();
        event.stopPropagation();
      }}
      onPointerMove={event => controls?.hover(preview(event.currentTarget), event)}
      onPointerLeave={event => { if (event.pointerType === "mouse") controls?.close(event.currentTarget); }}
      onFocus={event => controls?.focus(preview(event.currentTarget))}
      onBlur={event => controls?.close(event.currentTarget)}
      onKeyDown={event => { if (event.key === "Escape") controls?.dismiss(); }}
    >
      {thumbnail && cover && <Image unoptimized className="sheet-album-title-thumb" src={cover} alt="" width={44} height={44} loading="lazy" />}
      <b>{title}</b>
    </AlbumContextLink>
  );
}
