-- Freeze the editor and keep its drafts, publications and assets as an archive.
revoke all on table public.profile_custom_theme_drafts,
  public.profile_custom_theme_publications, public.profile_custom_theme_assets
  from public, anon, authenticated, service_role;

revoke execute on function public.save_my_profile_custom_theme_draft(jsonb, bigint, boolean),
  public.reset_my_profile_custom_theme_draft(bigint),
  public.publish_my_profile_custom_theme(bigint),
  public.profile_custom_theme_asset_is_published(uuid),
  public.profile_custom_theme_asset_is_referenced(uuid)
  from public, anon, authenticated, service_role;

drop policy if exists "Members and visitors read allowed custom theme objects" on storage.objects;
drop policy if exists "Members delete their custom theme objects" on storage.objects;
drop policy if exists "profile theme asset owners can insert objects" on storage.objects;

-- The constraint prevents reactivation through the standard RPC or a direct
-- profile update. Adding it first also prevents a write during the backfill.
do $retire$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.member_public_profiles'::regclass
      and conname = 'member_public_profiles_no_custom_theme'
  ) then
    alter table public.member_public_profiles
      add constraint member_public_profiles_no_custom_theme
      check (profile_theme is distinct from 'custom') not valid;
  end if;
end;
$retire$;

update public.member_public_profiles
set profile_theme = 'dol-ziklub'
where profile_theme = 'custom';

alter table public.member_public_profiles validate constraint member_public_profiles_no_custom_theme;
