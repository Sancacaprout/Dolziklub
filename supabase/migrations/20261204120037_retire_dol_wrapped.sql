-- Retire only the Wrapped entry points. Keep the archived tables and any retained data.
drop function public.wrapped_events(timestamptz, timestamptz, text[]);
drop function public.wrapped_snapshot_meta(integer);
drop function public.wrapped_publish(integer, boolean, timestamptz, integer, jsonb, uuid, text);
drop function public.wrapped_read(integer, uuid, uuid, boolean);
drop function public.wrapped_preference(integer, uuid, boolean, text, boolean);
drop function public.wrapped_notify(integer);
drop function private.wrapped_word_count(text);

revoke all on private.wrapped_snapshots, private.wrapped_preferences, private.wrapped_launches, private.wrapped_repairs
  from public, anon, authenticated, service_role;

-- Stop collecting this Wrapped-specific field while preserving existing values.
alter table private.jukebox_verdicts alter column submitted_at drop default;

insert into public.site_updates (id, published_on, display_order, content)
values ('dol-wrapped-2026', date '2026-12-04', 0,
  jsonb_build_object(
    'title', 'DOL WRAPPED · annonce retirée',
    'summary', 'Une ouverture avait été annoncée pour le 15 décembre 2026. Le projet DOL WRAPPED a été abandonné avant son ouverture.',
    'categories', jsonb_build_array('Statistiques'),
    'added', '[]'::jsonb, 'fixed', '[]'::jsonb, 'improved', '[]'::jsonb, 'links', '[]'::jsonb
  ))
on conflict (id) do update set content = excluded.content;
