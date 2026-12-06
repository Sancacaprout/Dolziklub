-- Follow the existing Paris schedule and project only the track that is on air.
create function public.jukebox_public_broadcast()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('now',clock.at_time,'broadcast',(
    select jsonb_build_object(
      'end',private.jukebox_at(t.slot+2),
      'track',jsonb_build_object(
        'id',t.track_id,'title',t.metadata->'title','artist',t.metadata->'artist',
        'album',t.metadata->'album','year',t.metadata->'year','duration',t.metadata->'duration',
        'cover',t.metadata->'cover','palette',t.metadata->'palette',
        'appearanceVersion',t.metadata->'appearanceVersion'
      )
    )
    from private.jukebox_slots(clock.at_time) s
    join private.jukebox_tracks t on t.slot=s and t.state='booked'
    where private.jukebox_at(t.slot)<=clock.at_time and clock.at_time<private.jukebox_at(t.slot+2)
  ))
  from (select now() as at_time) clock;
$$;
revoke all on function public.jukebox_public_broadcast() from public, anon, authenticated;
grant execute on function public.jukebox_public_broadcast() to service_role;
