create table private.jukebox_broadcast_views (
  member_id uuid primary key references public.member_profiles(id) on delete cascade,
  broadcast_id uuid not null references private.jukebox_tracks(id) on delete cascade,
  slot date not null
);

alter table private.jukebox_broadcast_views enable row level security;
revoke all on private.jukebox_broadcast_views from public, anon, authenticated;

create or replace function public.jukebox_mark_broadcast_seen(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  broadcast_slot date;
begin
  if not private.jukebox_member(actor) then raise exception 'Connexion membre requise.'; end if;
  select track.slot into broadcast_slot
  from private.jukebox_tracks track
  where track.id = p_id and track.state = 'booked'
    and private.jukebox_at(track.slot) <= now()
    and private.jukebox_at(track.slot + 2) > now();
  if not found then return; end if;

  insert into private.jukebox_broadcast_views (member_id, broadcast_id, slot)
  values (actor, p_id, broadcast_slot)
  on conflict (member_id) do update
    set broadcast_id = excluded.broadcast_id, slot = excluded.slot
    where jukebox_broadcast_views.slot < excluded.slot;
end;
$$;

revoke all on function public.jukebox_mark_broadcast_seen(uuid) from public, anon, authenticated;
grant execute on function public.jukebox_mark_broadcast_seen(uuid) to authenticated;

create or replace function public.jukebox_data(p_admin boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=(select auth.uid()); at_time timestamptz:=now(); start_week date; today date;
  next_slot date; unavailable text; schedule jsonb; archive jsonb;
begin
  if not private.jukebox_member(actor) then raise exception 'Connexion membre requise.'; end if;
  p_admin:=coalesce(p_admin,false);
  if p_admin then perform private.require_draw_admin(); end if;
  start_week:=private.jukebox_week(at_time);
  today:=(at_time at time zone 'Europe/Paris')::date;
  next_slot:=private.jukebox_next_slot(actor,at_time);
  if next_slot is null then
    unavailable:=case when exists(select 1 from private.jukebox_tracks where owner_id=actor and state<>'cancelled' and week>=start_week)
      then 'reserved' else 'full' end;
  end if;
  select jsonb_agg(
    jsonb_build_object('slot',s,'week',private.jukebox_week(private.jukebox_at(s)),
      'start',private.jukebox_at(s),'end',private.jukebox_at(s+2),
      'status',case when t.state='withdrawn' then 'withdrawn'
        when private.jukebox_at(s)>at_time then case when t.id is null then 'free' else 'reserved' end
        when t.id is null then 'expired' when private.jukebox_at(s+2)>at_time then 'active' else 'ended' end,
      'owner',case when t.id is not null then private.jukebox_avatar(t.owner_id) end,
      'entry',case when t.id is not null and (p_admin or t.owner_id=actor or private.jukebox_at(s)<=at_time)
        then private.jukebox_snapshot_track(t,actor,p_admin or (private.jukebox_at(s)<=at_time and t.state<>'withdrawn')) end)
    order by s) into schedule
  from private.jukebox_slots(at_time) s
  left join private.jukebox_tracks t on t.slot=s and t.state<>'cancelled';
  with verdict_stats as (
    select proposal_id,count(*) as votes,avg(rating) as mean,stddev_pop(rating) as spread
    from private.jukebox_verdicts where hidden_at is null group by proposal_id
  )
  select coalesce(jsonb_agg(private.jukebox_snapshot_track(t,actor,p_admin or t.state='booked') ||
      jsonb_build_object('count',coalesce(v.votes,0),'average',round(v.mean,9),'spread',round(v.spread,9))
      order by t.slot desc,t.id),'[]') into archive
  from private.jukebox_tracks t left join verdict_stats v on v.proposal_id=t.id
  where (private.jukebox_at(t.slot)<=at_time or (p_admin and t.state='cancelled')) and (p_admin or t.state<>'cancelled');
  return jsonb_build_object('now',at_time,'week',start_week,'sunday',extract(isodow from today)=7,
    'nextChange',private.jukebox_at(today+1),'nextSlot',next_slot,'unavailable',unavailable,
    'nextOpening',private.jukebox_at(case when unavailable='reserved' and exists(
      select 1 from private.jukebox_tracks where owner_id=actor and state<>'cancelled' and week=start_week+7)
      then start_week+14 else start_week+7 end),
    'seenBroadcast',case when not p_admin then (select broadcast_id from private.jukebox_broadcast_views where member_id=actor) end,
    'schedule',schedule,'archive',archive);
end;
$$;
