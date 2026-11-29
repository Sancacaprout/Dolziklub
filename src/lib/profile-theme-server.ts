import "server-only";

import { defaultProfileTheme, isProfileThemeId, type ProfileThemeId } from "@/lib/profile-themes";
import { getOptionalSupabaseServerReader } from "@/lib/supabase/server-reader";

export async function getPublishedProfileTheme(username: string | null): Promise<ProfileThemeId> {
  const supabase = getOptionalSupabaseServerReader();
  if (!username || !supabase) return defaultProfileTheme;

  const { data: profile } = await supabase
    .from("member_public_profiles")
    .select("profile_theme,profile_theme_selected_at")
    .eq("username", username)
    .maybeSingle();

  return profile?.profile_theme_selected_at && isProfileThemeId(profile.profile_theme)
    ? profile.profile_theme
    : defaultProfileTheme;
}
