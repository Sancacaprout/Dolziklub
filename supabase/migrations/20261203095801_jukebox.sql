create table private.jukebox_tracks (
  id uuid primary key default gen_random_uuid(),
  slot date not null check (extract(isodow from slot) in (1,3,5)),
  week date generated always as (slot - (extract(isodow from slot)::integer - 1)) stored,
  owner_id uuid references public.member_profiles(id) on delete set null,
  track_id bigint not null check (track_id > 0),
  isrc text check (isrc is null or isrc ~ '^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$'),
  metadata jsonb not null check (jsonb_typeof(metadata) = 'object'),
  note text not null default '' check (char_length(note) <= 600),
  state text not null default 'booked' check (state in ('booked','cancelled','withdrawn')),
  created_at timestamptz not null default now()
);
create unique index jukebox_one_slot on private.jukebox_tracks (slot) where state <> 'cancelled';
create unique index jukebox_one_id on private.jukebox_tracks (track_id) where state <> 'cancelled';
create unique index jukebox_one_isrc on private.jukebox_tracks (isrc) where state <> 'cancelled' and isrc is not null;
create unique index jukebox_one_member_week on private.jukebox_tracks (owner_id,week) where state <> 'cancelled';
create table private.jukebox_verdicts (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references private.jukebox_tracks(id),
  member_id uuid references public.member_profiles(id) on delete set null,
  rating numeric not null check (rating between 0 and 5 and rating*2 = trunc(rating*2)),
  comment text not null check (char_length(btrim(comment)) between 1 and 4000),
  updated_at timestamptz not null default now(),
  hidden_at timestamptz,
  unique (proposal_id,member_id)
);
create table private.jukebox_audit (
  id bigint generated always as identity primary key,
  proposal_id uuid not null references private.jukebox_tracks(id),
  actor_id uuid references public.member_profiles(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index jukebox_audit_proposal on private.jukebox_audit(proposal_id,created_at desc);
alter table private.jukebox_tracks enable row level security;
alter table private.jukebox_verdicts enable row level security;
alter table private.jukebox_audit enable row level security;
revoke all on private.jukebox_tracks, private.jukebox_verdicts, private.jukebox_audit from public, anon, authenticated;

create function private.jukebox_at(p_day date) returns timestamptz language sql immutable set search_path = '' as $$
  select p_day::timestamp at time zone 'Europe/Paris';
$$;
create function private.jukebox_week(p_time timestamptz) returns date language sql immutable set search_path = '' as $$
  select date_trunc('week', p_time at time zone 'Europe/Paris')::date;
$$;
create function private.jukebox_slots(p_time timestamptz) returns setof date language sql immutable set search_path = '' as $$
  select private.jukebox_week(p_time) + d from unnest(array[0,2,4,7,9,11]) d;
$$;
create function private.jukebox_member(p_actor uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.member_profiles p join auth.users u on u.id=p.id where p.id=p_actor
    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now()));
$$;
create function private.jukebox_avatar(p_actor uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce((select jsonb_build_object('name',p.display_name,'username',p.username,'avatarPath',v.avatar_path)
    from public.member_profiles p left join public.member_public_profiles v on v.id=p.id where p.id=p_actor),
    jsonb_build_object('name','Ancien membre','username',null,'avatarPath',null));
$$;
create function private.jukebox_next_slot(p_actor uuid,p_time timestamptz) returns date language sql stable set search_path = '' as $$
  select min(s) from private.jukebox_slots(p_time) s
  where private.jukebox_at(s)>p_time
    and not exists(select 1 from private.jukebox_tracks t where t.slot=s and t.state<>'cancelled')
    and not exists(select 1 from private.jukebox_tracks t where t.owner_id=p_actor and t.state<>'cancelled'
      and t.week >= private.jukebox_week(p_time));
$$;

-- If the earliest remaining booking cannot move, keep it in place. Never overtake it.
create function private.jukebox_compact(p_actor uuid,p_time timestamptz,p_reason text default null) returns void language plpgsql set search_path = '' as $$
declare hole date; candidate private.jukebox_tracks%rowtype;
begin
  for hole in select s from private.jukebox_slots(p_time) s where private.jukebox_at(s)>p_time order by s loop
    if exists(select 1 from private.jukebox_tracks t where t.slot=hole and t.state<>'cancelled') then continue; end if;
    select * into candidate from private.jukebox_tracks t where t.slot>hole and t.state='booked' order by t.slot limit 1;
    if not found then exit; end if;
    if exists(select 1 from private.jukebox_tracks t where t.owner_id=candidate.owner_id and t.id<>candidate.id
      and t.state<>'cancelled' and t.week=private.jukebox_week(private.jukebox_at(hole))) then continue; end if;
    update private.jukebox_tracks set slot=hole where id=candidate.id;
    insert into private.jukebox_audit (proposal_id,actor_id,action,detail)
      values(candidate.id,p_actor,'move',jsonb_build_object('from',candidate.slot,'to',hole,'reason',p_reason));
  end loop;
end;
$$;

-- Metadata is validated by the Deezer server adapter. The browser has no grant on this RPC.
create function public.jukebox_reservation(p_actor uuid,p_action text,p_id uuid default null,
  p_track jsonb default null,p_note text default null,p_expected date default null,p_reason text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare at_time timestamptz; t private.jukebox_tracks%rowtype; chosen date; recording bigint;
  code text; admin boolean; motive text:=nullif(btrim(p_reason),''); safe_note text:=btrim(coalesce(p_note,''));
begin
  if not private.jukebox_member(p_actor) then raise exception 'Connexion membre requise.'; end if;
  select coalesce(role='admin',false) into admin from public.member_profiles where id=p_actor;
  perform pg_advisory_xact_lock(77405231);
  at_time:=clock_timestamp();
  if p_action not in ('reserve','replace','note','cancel','withdraw','compact') or p_action is null then raise exception 'Action inconnue.'; end if;
  if char_length(safe_note)>600 or char_length(coalesce(motive,''))>500 then raise exception 'Le texte est trop long.'; end if;
  if p_action='compact' then
    if not admin or motive is null then raise exception 'Un motif administrateur est requis.'; end if;
    perform private.jukebox_compact(p_actor,at_time,motive);
    return null;
  end if;
  if p_action='reserve' then
    chosen:=private.jukebox_next_slot(p_actor,at_time);
    if chosen is null then raise exception 'Aucun créneau accessible pour le moment.'; end if;
    if chosen is distinct from p_expected then raise exception 'La programmation a changé. Vérifie le nouveau créneau avant de confirmer.'; end if;
  else
    select * into t from private.jukebox_tracks where id=p_id and state='booked' for update;
    if not found or (t.owner_id is distinct from p_actor and not admin) then raise exception 'Réservation introuvable.'; end if;
    if (t.owner_id is distinct from p_actor or p_action='withdraw') and motive is null then raise exception 'Un motif administrateur est requis.'; end if;
    if p_action='withdraw' then
      if not admin or private.jukebox_at(t.slot)>at_time then raise exception 'Ce retrait est réservé à un morceau déjà diffusé.'; end if;
      update private.jukebox_tracks set state='withdrawn' where id=t.id;
    else
      if private.jukebox_at(t.slot)<=at_time then raise exception 'Ce créneau a déjà commencé.'; end if;
      if p_action='cancel' then update private.jukebox_tracks set state='cancelled' where id=t.id; end if;
      if p_action='note' then update private.jukebox_tracks set note=safe_note where id=t.id; end if;
    end if;
  end if;
  if p_action in ('reserve','replace') then
    if p_track is null or not coalesce(p_track->>'id' ~ '^[1-9][0-9]{0,14}$',false)
      or nullif(btrim(p_track->>'title'),'') is null or nullif(btrim(p_track->>'artist'),'') is null then
      raise exception 'Titre Deezer invalide.';
    end if;
    recording:=(p_track->>'id')::bigint; code:=nullif(p_track->>'isrc','');
    if exists(select 1 from private.jukebox_tracks x where x.state<>'cancelled' and x.id is distinct from t.id
      and (x.track_id=recording or (code is not null and x.isrc=code))) then
      raise exception 'Cet enregistrement est déjà réservé ou a déjà été diffusé.';
    end if;
    if p_action='reserve' then
      insert into private.jukebox_tracks(slot,owner_id,track_id,isrc,metadata,note)
        values(chosen,p_actor,recording,code,p_track,safe_note) returning * into t;
    else
      update private.jukebox_tracks set track_id=recording,isrc=code,metadata=p_track,note=safe_note where id=t.id;
    end if;
  end if;
  insert into private.jukebox_audit(proposal_id,actor_id,action,detail)
    values(t.id,p_actor,p_action,jsonb_strip_nulls(jsonb_build_object('reason',motive,'slot',t.slot,'previousNote',case when p_action in ('replace','note') then t.note end,
      'previousTrackId',case when p_action='replace' then t.track_id end)));
  if p_action='cancel' then perform private.jukebox_compact(p_actor,at_time); end if;
  return t.id;
end;
$$;

create function public.jukebox_verdict(p_id uuid,p_action text,p_rating numeric default null,p_comment text default null,
  p_verdict uuid default null,p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid:=(select auth.uid()); t private.jukebox_tracks%rowtype; at_time timestamptz;
begin
  if not private.jukebox_member(actor) then raise exception 'Connexion membre requise.'; end if;
  select * into t from private.jukebox_tracks where id=p_id and state<>'cancelled' for update;
  at_time:=clock_timestamp();
  if not found or private.jukebox_at(t.slot)>at_time then raise exception 'Morceau introuvable.'; end if;
  if p_action='moderate' then
    perform private.require_draw_admin();
    if coalesce(char_length(btrim(p_reason)),0) not between 1 and 500 then raise exception 'Un motif administrateur est requis.'; end if;
    update private.jukebox_verdicts set hidden_at=at_time where id=p_verdict and proposal_id=t.id and hidden_at is null;
    if not found then raise exception 'Verdict introuvable.'; end if;
    insert into private.jukebox_audit(proposal_id,actor_id,action,detail)
      values(t.id,actor,'moderate',jsonb_build_object('verdict',p_verdict,'reason',btrim(p_reason)));
    return;
  end if;
  if t.state<>'booked' or at_time>=private.jukebox_at(t.slot+2) then raise exception 'Les verdicts sont clôturés.'; end if;
  if t.owner_id=actor then raise exception 'Tu ne peux pas noter ton propre morceau.'; end if;
  if p_action='delete' then
    delete from private.jukebox_verdicts where proposal_id=t.id and member_id=actor and hidden_at is null;
  elsif p_action='save' then
    if p_rating is null or p_rating not between 0 and 5 or p_rating*2<>trunc(p_rating*2)
      or coalesce(char_length(btrim(p_comment)),0) not between 1 and 4000 then raise exception 'Saisis une note sur 5 par demi-point et un commentaire.'; end if;
    insert into private.jukebox_verdicts as v(proposal_id,member_id,rating,comment,updated_at)
      values(t.id,actor,p_rating,btrim(p_comment),at_time)
      on conflict(proposal_id,member_id) do update set rating=excluded.rating,comment=excluded.comment,updated_at=excluded.updated_at
      where v.hidden_at is null;
    if not found then raise exception 'Ce verdict a été retiré par la modération.'; end if;
  else raise exception 'Action inconnue.'; end if;
end;
$$;

create function private.jukebox_snapshot_track(p_track private.jukebox_tracks,p_actor uuid,p_full boolean)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id',p_track.id,'slot',p_track.slot,'week',p_track.week,
    'start',private.jukebox_at(p_track.slot),'end',private.jukebox_at(p_track.slot+2),
    'owner',private.jukebox_avatar(p_track.owner_id),'own',coalesce(p_track.owner_id=p_actor,false),
    'state',p_track.state,
    'track',case when p_full then p_track.metadata end,'note',case when p_full then p_track.note end);
$$;
create function public.jukebox_data(p_admin boolean default false)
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
        then private.jukebox_snapshot_track(t,actor,p_admin or t.state<>'withdrawn') end)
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
    'schedule',schedule,'archive',archive);
end;
$$;

create function public.jukebox_detail(p_id uuid,p_admin boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=(select auth.uid()); t private.jukebox_tracks%rowtype; at_time timestamptz:=now();
  reviews jsonb; own_hidden boolean; audit jsonb; deliveries jsonb;
begin
  if not private.jukebox_member(actor) then raise exception 'Connexion membre requise.'; end if;
  p_admin:=coalesce(p_admin,false);
  if p_admin then perform private.require_draw_admin(); end if;
  select * into t from private.jukebox_tracks where id=p_id;
  if not found or (not p_admin and (t.state='cancelled' or
    (private.jukebox_at(t.slot)>at_time and t.owner_id is distinct from actor))) then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'rating',v.rating,'comment',v.comment,'hidden',v.hidden_at is not null,
      'own',coalesce(v.member_id=actor,false),'author',private.jukebox_avatar(v.member_id)) order by v.updated_at,v.id),'[]') into reviews
  from private.jukebox_verdicts v where v.proposal_id=t.id and (p_admin or (t.state='booked' and v.hidden_at is null));
  select exists(select 1 from private.jukebox_verdicts where proposal_id=t.id and member_id=actor and hidden_at is not null) into own_hidden;
  if p_admin then
    select coalesce(jsonb_agg(jsonb_build_object('action',a.action,'at',a.created_at,'detail',a.detail,'actor',private.jukebox_avatar(a.actor_id))
      order by a.created_at desc,a.id desc),'[]') into audit from private.jukebox_audit a where a.proposal_id=t.id;
    select coalesce(jsonb_object_agg(status,n),'{}') into deliveries from (
      select status,count(*) n from private.club_email_outbox where kind='jukebox' and ref=t.id::text group by status
    ) jobs;
  end if;
  return private.jukebox_snapshot_track(t,actor,p_admin or t.state='booked') || jsonb_build_object('reviews',reviews,'ownHidden',own_hidden,
    'canReview',t.state='booked' and t.owner_id is distinct from actor and not own_hidden
      and private.jukebox_at(t.slot)<=at_time and private.jukebox_at(t.slot+2)>at_time,
    'audit',audit,'deliveries',deliveries);
end;
$$;

revoke all on function private.jukebox_at(date),private.jukebox_week(timestamptz),private.jukebox_slots(timestamptz),
  private.jukebox_member(uuid),private.jukebox_avatar(uuid),private.jukebox_next_slot(uuid,timestamptz),
  private.jukebox_compact(uuid,timestamptz,text),private.jukebox_snapshot_track(private.jukebox_tracks,uuid,boolean)
  from public,anon,authenticated;
revoke all on function public.jukebox_data(boolean),public.jukebox_detail(uuid,boolean),
  public.jukebox_verdict(uuid,text,numeric,text,uuid,text),
  public.jukebox_reservation(uuid,text,uuid,jsonb,text,date,text) from public,anon,authenticated;
grant execute on function public.jukebox_data(boolean),public.jukebox_detail(uuid,boolean),
  public.jukebox_verdict(uuid,text,numeric,text,uuid,text) to authenticated;
grant execute on function public.jukebox_reservation(uuid,text,uuid,jsonb,text,date,text) to service_role;

-- Add one opt-in kind to the shared budget, outbox, cron and renderer.
alter table private.club_email_contacts
  drop constraint club_email_contacts_preferences_check,
  add constraint club_email_contacts_preferences_check
    check (preferences <@ array['proposal','album','global','verdict','j3','j1','late','extra_request','extra_album','update','jukebox']);
alter table private.club_email_outbox
  drop constraint club_email_outbox_kind_check,
  add constraint club_email_outbox_kind_check
    check (kind in ('draw','proposal','album','global','verdict','j3','j1','late','extra_request','extra_album','update','test','jukebox'));

create or replace function public.club_email_member(p_member uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.club_email_contacts%rowtype; address text; requested_key text; candidate bytea;
  difference integer := 0; i integer;
begin
  if not exists(select 1 from public.member_profiles where id=p_member) then return jsonb_build_object('error','member'); end if;
  if p_action='read' then
    select * into c from private.club_email_contacts where member_id=p_member;
    return jsonb_build_object('verified',c.verified_address,'pending',c.pending_address,'expired',coalesce(c.expires_at<=now(),false),
      'preferences',coalesce(c.preferences,'{}'),'suspended',coalesce(c.suspended,false),
      'dismissed',coalesce(c.dismissed,false),'withdrawn',coalesce(c.withdrawn,false),'tries',coalesce(c.code_tries,0));
  end if;
  insert into private.club_email_contacts(member_id) values(p_member) on conflict do nothing;
  select * into strict c from private.club_email_contacts where member_id=p_member for update;
  case p_action
    when 'dismiss' then update private.club_email_contacts set dismissed=true where member_id=p_member;
    when 'preferences' then
      if jsonb_typeof(p_data->'preferences') is distinct from 'array' then return jsonb_build_object('error','input'); end if;
      if jsonb_array_length(p_data->'preferences')>11 or exists(
        select 1 from jsonb_array_elements_text(p_data->'preferences') item
        where item is null or item not in ('proposal','album','global','verdict','j3','j1','late','extra_request','extra_album','update','jukebox')
      ) then return jsonb_build_object('error','input'); end if;
      update private.club_email_contacts set preferences=array(select distinct jsonb_array_elements_text(p_data->'preferences')) where member_id=p_member;
    when 'withdraw' then
      update private.club_email_contacts set verified_address=null,verified_at=null,pending_address=null,code_hash=null,
        expires_at=null,withdrawn=true,dismissed=true,suspended=false where member_id=p_member;
    when 'issue' then
      address := p_data->>'address';
      requested_key := p_data->>'addressKey';
      candidate := decode(p_data->>'hash','hex');
      if address is null or address <> lower(btrim(address)) or length(address)>254
         or requested_key is null or requested_key !~ '^[0-9a-f]{64}$' or octet_length(candidate) is distinct from 32 then return jsonb_build_object('error','input'); end if;
      perform pg_advisory_xact_lock(hashtextextended(requested_key,1729));
      if c.last_code_at > now()-interval '60 seconds' or exists(
        select 1 from private.club_email_codes where member_id=p_member and created_at>now()-interval '1 day'
        having count(*)>=10 or count(*) filter(where created_at>now()-interval '1 hour')>=5
      ) or exists(
        select 1 from private.club_email_codes codes where codes.address_key=requested_key and created_at>now()-interval '1 day'
        having count(*)>=10 or count(*) filter(where created_at>now()-interval '1 hour')>=5
      ) then return jsonb_build_object('error','rate'); end if;
      if not private.club_email_reserve((p_data->>'limit')::integer,true) then return jsonb_build_object('error','budget'); end if;
      insert into private.club_email_codes(member_id,address_key) values(p_member,requested_key);
      update private.club_email_contacts set pending_address=address,code_hash=candidate,expires_at=now()+interval '10 minutes',
        code_tries=0,last_code_at=now(),dismissed=true where member_id=p_member;
    when 'verify' then
      if c.pending_address is null or c.pending_address is distinct from (p_data->>'address') or c.code_hash is null
         or c.expires_at<=now() or c.code_tries>=5 then return jsonb_build_object('error','expired'); end if;
      candidate := decode(p_data->>'hash','hex');
      if octet_length(candidate) is distinct from 32 then return jsonb_build_object('error','input'); end if;
      for i in 0..31 loop
        difference := difference | (get_byte(candidate,i) # get_byte(c.code_hash,i));
      end loop;
      if difference<>0 then
        update private.club_email_contacts set code_tries=c.code_tries+1 where member_id=p_member;
        return jsonb_build_object('error',case when c.code_tries>=4 then 'expired' else 'code' end);
      end if;
      begin
        update private.club_email_contacts set verified_address=c.pending_address,verified_at=now(),pending_address=null,
          code_hash=null,expires_at=null,suspended=false,withdrawn=false,dismissed=true where member_id=p_member;
      exception when unique_violation then
        update private.club_email_contacts set pending_address=null,code_hash=null,expires_at=null where member_id=p_member;
        return jsonb_build_object('error','duplicate');
      end;
    else return jsonb_build_object('error','input');
  end case;
  return public.club_email_member(p_member,'read');
end;
$$;

create or replace function private.club_email_item(p_member uuid,p_kind text,p_ref text,p_occurrence text,p_preferences text[])
returns jsonb language plpgsql stable set search_path='' as $$
declare item jsonb; action record; selected_kind text:=p_kind;
begin
  if p_kind='draw' then
    select jsonb_build_object('type','draw','draw',draw.draw_number,'href','/tableur',
      'proposalHref',(select '/tableur?proposal='||entry.id from public.club_draw_entries entry join private.club_email_tasks() task on task.ref=entry.id::text and task.kind='proposal'
        where entry.draw_number=draw.draw_number and task.member_id=p_member order by entry.position limit 1))
      into item from public.club_draws draw join public.member_profiles profile on profile.id=p_member
      where draw.draw_number::text=p_ref and draw.status='published'
        and lower(profile.username) in (select lower(name) from unnest(draw.participant_usernames) name);
  elsif p_kind in ('album','global','verdict') then
    if not(p_kind=any(p_preferences)) then
      if 'verdict'=any(p_preferences) then selected_kind:='verdict'; else return null; end if;
    end if;
    select jsonb_build_object('type',selected_kind,'href','/tableur?review='||entry.id,'title',task.title,'artist',task.artist,
      'due',task.due,'coverPath',entry.cover_path,'proposer',coalesce(profile.display_name,entry.proposed_by_name))
      into item from private.club_email_tasks() task join public.club_draw_entries entry on entry.id::text=task.ref
      left join public.member_profiles profile on profile.id=entry.proposed_by
      where task.ref=p_ref and task.member_id=p_member and task.kind='verdict';
  elsif not(p_kind='test' or p_kind=any(p_preferences)) then return null;
  elsif p_kind='jukebox' then
    select jsonb_build_object('type','jukebox','href','/jukebox?morceau='||t.id,
      'title',t.metadata->>'title','artist',t.metadata->>'artist','cover',t.metadata->>'cover',
      'proposer',private.jukebox_avatar(t.owner_id)->>'name') into item
    from private.jukebox_tracks t where t.id::text=p_ref and t.state='booked'
      and private.jukebox_at(t.slot)<=now() and now()<private.jukebox_at(t.slot+2);
  elsif p_kind in ('proposal','j3','j1','late') then
    select * into action from private.club_email_tasks() task where task.member_id=p_member and task.ref=p_ref
      and (case when p_kind='proposal' then task.kind='proposal' else split_part(p_occurrence,':',1)=task.kind end)
      and (p_kind='proposal' or split_part(p_occurrence,':',2)=extract(epoch from task.due)::bigint::text)
      and (case p_kind when 'j3' then now()+interval '24 hours'<task.due and task.due<=now()+interval '84 hours'
                        when 'j1' then now()<task.due and task.due<=now()+interval '24 hours'
                        when 'late' then now()>=task.due else true end)
      order by task.kind limit 1;
    if found then
      item := jsonb_build_object('type',p_kind,'href','/tableur?'||case when action.kind='proposal' then 'proposal' else 'review' end||'='||action.ref,
        'due',action.due,'title',action.title,'artist',action.artist,
        'task',case when action.kind='proposal' then 'Ta proposition' else 'Ton avis sur « '||action.title||' »' end);
    end if;
  elsif p_kind in ('extra_request','extra_album') then
    select jsonb_build_object('type',p_kind,'href','/tableur?extra='||extra.id||case when p_kind='extra_request' then '&mode=propose' else '&mode=listen' end,'title',extra.album_title,'artist',extra.album_artist,
      'coverPath',case when p_kind='extra_album' then extra.cover_path end,'proposer',case when p_kind='extra_request' then extra.requester_display_name else extra.proposer_display_name end)
      into item from public.extra_listening_requests extra where extra.id::text=p_ref and
      ((p_kind='extra_request' and extra.proposer_id=p_member and extra.status='pending_proposal')
       or (p_kind='extra_album' and extra.requester_id=p_member and extra.status in ('album_proposed','listening')
         and extract(epoch from extra.proposed_at)::text=p_occurrence));
  elsif p_kind='update' then
    select jsonb_build_object('type','update','href','/mises-a-jour','title',content->>'title')
      into item from public.site_updates where id=p_ref and published_on<=(now() at time zone 'Europe/Paris')::date;
  elsif p_kind='test' then
    item := jsonb_build_object('type','update','href','/compte#notifications-email','title','Test d’envoi administrateur');
  end if;
  return item;
end;
$$;

create or replace function public.club_email_cron(p_finish text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare settings private.club_email_settings%rowtype;
begin
  select * into strict settings from private.club_email_settings for update;
  if p_finish is not null then
    update private.club_email_settings set cron_finished=now(),cron_result=left(p_finish,80);
    return true;
  end if;
  if (settings.cron_started at time zone 'Europe/Paris')::date=(now() at time zone 'Europe/Paris')::date then return false; end if;
  update private.club_email_settings set cron_started=now(),cron_finished=null,cron_result='running';
  update private.club_email_outbox set status='uncertain' where status='processing' and last_attempt_at<now()-interval '5 minutes';
  update private.club_email_outbox set status='cancelled' where status in ('pending','temporary') and created_at<now()-interval '4 days';
  update private.club_email_outbox set provider_id=null,result_code=null,dispatch=null
    where created_at<now()-interval '90 days' and (provider_id is not null or result_code is not null or dispatch is not null);
  delete from private.club_email_codes where created_at<now()-interval '2 days';
  delete from private.club_email_budget where day<(now() at time zone 'Europe/Paris')::date-90;
  delete from private.club_email_audit where created_at<now()-interval '90 days';
  update private.club_email_contacts set code_hash=null
    where code_hash is not null and expires_at<now();
  if settings.enabled_at is not null then
    perform private.club_email_enroll(c.member_id,'jukebox',t.id::text)
      from private.jukebox_tracks t cross join private.club_email_contacts c
      where t.state='booked' and private.jukebox_at(t.slot)>=settings.enabled_at
        and private.jukebox_at(t.slot)<=now() and now()<private.jukebox_at(t.slot+2)
        and c.verified_address is not null and not c.suspended and not c.withdrawn
        and 'jukebox'=any(c.preferences) and private.jukebox_member(c.member_id);
    perform private.club_email_enroll(profile.id,'draw',draw.draw_number::text)
      from public.club_draws draw join public.member_profiles profile
      on lower(profile.username) in (select lower(name) from unnest(draw.participant_usernames) name)
      where draw.status='published' and draw.published_at>=greatest(settings.enabled_at,now()-interval '36 hours');
    perform private.club_email_enroll(entry.listened_by,case when draw.draw_type='global' then 'global' else 'album' end,entry.id::text)
      from public.club_draw_entries entry join public.club_draws draw using(draw_number)
      where draw.status='published' and draw.published_at>=greatest(settings.enabled_at,now()-interval '36 hours')
        and nullif(btrim(entry.album_title),'') is not null and nullif(btrim(entry.album_artist),'') is not null;
    perform private.club_email_enroll(extra.proposer_id,'extra_request',extra.id::text)
      from public.extra_listening_requests extra where extra.status='pending_proposal'
      and extra.requested_at>=greatest(settings.enabled_at,now()-interval '36 hours');
    perform private.club_email_enroll(extra.requester_id,'extra_album',extra.id::text,extract(epoch from extra.proposed_at)::text)
      from public.extra_listening_requests extra where extra.status in ('album_proposed','listening')
      and extra.proposed_at>=greatest(settings.enabled_at,now()-interval '36 hours');
  end if;
  perform private.club_email_reminders();
  return true;
end;
$$;
