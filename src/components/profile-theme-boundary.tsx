"use client";

import { useEffect, type ReactNode } from "react";
import { WheelyThemeArt } from "@/components/wheely-theme-art";
import { defaultProfileTheme, type ProfileThemeId } from "@/lib/profile-themes";

export function ProfileThemeBoundary({
  initialTheme = null,
  forcedTheme,
  previewMode = false,
  lockedPreview = false,
  children,
}: {
  initialTheme?: ProfileThemeId | null;
  forcedTheme?: ProfileThemeId | null;
  previewMode?: boolean;
  lockedPreview?: boolean;
  children: ReactNode;
}) {
  useEffect(() => {
    document.body.classList.toggle("profile-preview-embed", previewMode);
    return () => document.body.classList.remove("profile-preview-embed");
  }, [previewMode]);

  const effectiveTheme = forcedTheme ?? initialTheme;
  if (!effectiveTheme || effectiveTheme === defaultProfileTheme) return <>{children}</>;

  return (
    <div className="profile-theme profile-theme--full-page" data-profile-theme={effectiveTheme}>
      {effectiveTheme === "wheely" ? <WheelyThemeArt variant="profile" /> : null}
      {effectiveTheme === "wheely" && previewMode && lockedPreview ? (
        <p className="profile-theme-locked-preview" role="status">APERÇU — THÈME VERROUILLÉ</p>
      ) : null}
      {children}
    </div>
  );
}
