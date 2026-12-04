"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";
import { assistanceHref, inAssistance } from "@/lib/assistance-routing";

export default function Link(props: ComponentProps<typeof NextLink>) {
  const pathname = usePathname();
  if (!inAssistance(pathname) || typeof props.href !== "string") return <NextLink {...props} />;
  const { href, prefetch, replace, scroll, shallow, locale, onNavigate, as, legacyBehavior, passHref, ...anchor } = props;
  void [prefetch, replace, scroll, shallow, locale, onNavigate, as, legacyBehavior, passHref];
  return <a {...anchor} href={assistanceHref(href)} />;
}
