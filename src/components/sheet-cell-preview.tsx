"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function SheetCellPreview({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open,setOpen] = useState(false);
  const cancelClose = () => { if (timer.current) clearTimeout(timer.current); };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); },[]);

  const show = () => {
    cancelClose();
    const anchor = trigger.current;
    const popover = panel.current;
    if (!anchor || !popover || popover.matches(":popover-open")) return;
    popover.showPopover();
    const rect = anchor.getBoundingClientRect();
    const width = popover.offsetWidth;
    const height = popover.offsetHeight;
    const top = rect.bottom + height + 10 <= window.innerHeight
      ? rect.bottom + 5
      : Math.max(10,rect.top - height - 5);
    popover.style.top = `${top}px`;
    popover.style.left = `${Math.max(10,Math.min(rect.left,window.innerWidth-width-10))}px`;
  };
  const hide = () => {
    cancelClose();
    if (panel.current?.matches(":popover-open")) panel.current.hidePopover();
  };
  const leave = () => { cancelClose(); timer.current=setTimeout(()=>{
    if (!panel.current?.contains(document.activeElement) && !trigger.current?.matches(":focus-visible")) hide();
  },170); };

  return <>
    <button ref={trigger} type="button" className="sheet-cell-trigger" aria-controls={id} aria-expanded={open}
      onPointerEnter={event=>{if(event.pointerType==="mouse") show();}}
      onPointerLeave={event=>{if(event.pointerType==="mouse") leave();}}
      onBlur={leave}
      onClick={event=>{if(open && event.detail!==0 && event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType!=="mouse") hide(); else show();}}
      onKeyDown={event=>{
        if (event.key==="ArrowDown") {
          event.preventDefault(); show(); panel.current?.querySelector<HTMLElement>("a,button")?.focus();
        }
      }}>{label}</button>
    <div id={id} ref={panel} popover="auto" className="sheet-cell-preview"
      onToggle={event=>setOpen(event.currentTarget.matches(":popover-open"))}
      onPointerEnter={cancelClose} onPointerLeave={event=>{if (event.pointerType==="mouse") leave();}}
      onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget)) leave();}}
      onClick={event=>{if((event.target as HTMLElement).closest("a,button")) hide();}}>{children}</div>
  </>;
}
