create table private.jukebox_sunday_views (
  member_id uuid primary key references public.member_profiles(id) on delete cascade,
  week date not null
);

alter table private.jukebox_sunday_views enable row level security;
revoke all on private.jukebox_sunday_views from public, anon, authenticated;

create function public.jukebox_mark_sunday_seen(p_week date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  at_time timestamptz := now();
begin
  if not private.jukebox_member(actor) then raise exception 'Connexion membre requise.'; end if;
  if p_week is distinct from private.jukebox_week(at_time)
    or extract(isodow from at_time at time zone 'Europe/Paris') <> 7 then return; end if;

  insert into private.jukebox_sunday_views (member_id, week)
  values (actor, p_week)
  on conflict (member_id) do update set week = excluded.week
    where jukebox_sunday_views.week < excluded.week;
end;
$$;

revoke all on function public.jukebox_mark_sunday_seen(date) from public, anon, authenticated;
grant execute on function public.jukebox_mark_sunday_seen(date) to authenticated;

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
    'seenSunday',case when not p_admin then (select week from private.jukebox_sunday_views where member_id=actor) end,
    'schedule',schedule,'archive',archive);
end;
$$;
