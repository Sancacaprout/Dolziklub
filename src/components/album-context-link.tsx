"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { albumReturn } from "@/lib/album-navigation";

export function AlbumContextLink({ href, returnAnchor, ...props }: Omit<ComponentProps<typeof Link>, "href"> & {
  href: string;
  returnAnchor?: string;
}) {
  const pathname = usePathname();
  const context = pathname && albumReturn(pathname + (returnAnchor ? "#" + returnAnchor : "")).href;
  const target = context && /^\/albums\/[\w-]+$/.test(href) && href !== pathname
    ? href + "?retour=" + encodeURIComponent(context)
    : href;
  return <Link {...props} href={target} />;
}
