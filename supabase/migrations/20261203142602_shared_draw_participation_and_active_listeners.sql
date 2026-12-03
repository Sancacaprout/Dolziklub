-- Pair the two currently open editions. Historical editions and votes retain their IDs and values.
select pg_advisory_xact_lock(85779281);
select private.open_next_draw_edition('standard'), private.open_next_draw_edition('global');
alter table private.next_classic_editions add column participation_cycle bigint;
alter table private.next_classic_responses add column common_choice boolean not null default false;
update private.next_classic_editions
  set participation_cycle = (select min(id) from private.next_classic_editions where locked_at is null)
  where locked_at is null;
create unique index next_draw_cycle_kind on private.next_classic_editions (participation_cycle, draw_type);

create or replace function private.open_next_draw_edition(p_draw_type text)
returns bigint language plpgsql set search_path = '' as $$
declare cycle bigint;
begin
  if p_draw_type is null or p_draw_type not in ('standard', 'global') then
    raise exception 'Type de tirage inconnu.';
  end if;
  perform pg_advisory_xact_lock(85779281);
  select max(participation_cycle) into cycle from private.next_classic_editions;
  if not exists (select 1 from private.next_classic_editions where participation_cycle=cycle and locked_at is null) then
    cycle:=coalesce(cycle,0)+1;
    insert into private.next_classic_editions(draw_type,participation_cycle) values ('standard',cycle),('global',cycle);
  end if;
  return (select id from private.next_classic_editions
    where participation_cycle=cycle and draw_type=p_draw_type and locked_at is null);
end;
$$;

create function private.next_draw_vote_states(p_cycle bigint, p_member uuid default null)
returns table(member_id uuid, state text, answer boolean, standard_answer boolean, global_answer boolean)
language sql stable set search_path = '' as $$
  with votes as (
    select r.member_id,
      bool_or(r.answer) filter(where e.draw_type='standard') as standard_raw,
      bool_or(r.answer) filter(where e.draw_type='global') as global_raw,
      bool_or(r.answer) filter(where e.draw_type='standard' and e.locked_at is null) as pending_standard,
      bool_or(r.answer) filter(where e.draw_type='global' and e.locked_at is null) as pending_global,
      bool_or(r.common_choice) as confirmed
    from private.next_classic_editions e join private.next_classic_responses r on r.edition_id=e.id
    where e.participation_cycle=p_cycle and (p_member is null or r.member_id=p_member)
    group by r.member_id
  ), states as (
    select *, not confirmed and standard_raw is distinct from global_raw as needs_confirmation,
      not confirmed and standard_raw is not null and global_raw is not null and standard_raw<>global_raw as conflict,
      coalesce(pending_standard,pending_global) as pending_answer
    from votes
  )
  select member_id,
    case when needs_confirmation then 'confirm' when pending_answer is true then 'yes'
         when pending_answer is false then 'no' else 'waiting' end,
    case when not needs_confirmation then pending_answer end,
    case when not conflict then pending_standard end, case when not conflict then pending_global end
  from states;
$$;

create function public.my_next_draw_participation(p_cycle bigint default null,p_answer boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); cycle bigint; result jsonb;
begin
  if not exists (
    select 1 from public.member_profiles p join auth.users u on u.id=p.id
    where p.id=actor and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
  ) then raise exception 'Connexion membre requise.'; end if;
  if p_cycle is not null or p_answer is not null then
    if p_cycle is null or p_answer is null then raise exception 'La réponse est incomplète.'; end if;
    perform pg_advisory_xact_lock(85779281);
    select max(participation_cycle) into cycle from private.next_classic_editions;
    if cycle is distinct from p_cycle then raise exception 'Ce cycle est clôturé. Recharge les réponses avant de voter.'; end if;
    insert into private.next_classic_responses as r (edition_id,member_id,answer,answered_at,common_choice)
      select e.id,actor,p_answer,now(),true from private.next_classic_editions e
      where e.participation_cycle=cycle and e.locked_at is null
    on conflict (edition_id,member_id) do update set answer=excluded.answer,answered_at=excluded.answered_at,common_choice=true
      where r.answer is distinct from excluded.answer or not r.common_choice;
  end if;

  -- Use one snapshot for the current cycle, its open slots and the member's response.
  with current_cycle as (select max(participation_cycle) as id from private.next_classic_editions)
  select jsonb_build_object('cycle',c.id,'state',coalesce(v.state,'waiting'),'answer',v.answer,
    'editions', (select jsonb_object_agg(e.draw_type,case when e.locked_at is null then e.id end)
      from private.next_classic_editions e where e.participation_cycle=c.id),
    'answers',jsonb_build_object('standard',v.standard_answer,'global',v.global_answer))
  into result from current_cycle c left join lateral private.next_draw_vote_states(c.id,actor) v on true;
  return result;
end;
$$;

create function public.admin_next_draw_participation()
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform private.require_draw_admin();
  with current_cycle as (select max(participation_cycle) as id from private.next_classic_editions)
  select jsonb_build_object('cycle',c.id,
    'editions',(select jsonb_object_agg(e.draw_type,case when e.locked_at is null then e.id end)
      from private.next_classic_editions e where e.participation_cycle=c.id),
    'classicDraft',exists(select 1 from public.club_draws where draw_type='standard' and status='draft'),
    'members',coalesce((
      select jsonb_agg(jsonb_build_object('username',p.username,'name',p.display_name,'state',coalesce(v.state,'waiting'),
        'answers',jsonb_build_object('standard',v.standard_answer,'global',v.global_answer)) order by lower(p.display_name),p.username)
      from public.member_profiles p join auth.users u on u.id=p.id
      left join private.next_draw_vote_states(c.id) v on v.member_id=p.id
      where u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    ),'[]'::jsonb)) into result from current_cycle c;
  return result;
end;
$$;

-- Older clients can still read their original shape. Votes through either legacy RPC are atomic too.
create or replace function public.my_next_draw_responses(
  p_draw_type text default null,p_edition bigint default null,p_answer boolean default null
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare response jsonb; cycle bigint;
begin
  if p_draw_type is not null or p_edition is not null or p_answer is not null then
    if p_edition is null or p_answer is null or p_draw_type is null or p_draw_type not in ('standard','global') then
      raise exception 'La réponse est incomplète.';
    end if;
    perform pg_advisory_xact_lock(85779281);
    select participation_cycle into cycle from private.next_classic_editions
      where id=p_edition and draw_type=p_draw_type and locked_at is null;
    if cycle is null then raise exception 'Cette édition est clôturée. Recharge les réponses avant de voter.'; end if;
    response:=public.my_next_draw_participation(cycle,p_answer);
  else
    response:=public.my_next_draw_participation();
  end if;
  return jsonb_build_object(
    'standard',jsonb_build_object('edition',response->'editions'->'standard','answer',response->'answers'->'standard'),
    'global',jsonb_build_object('edition',response->'editions'->'global','answer',response->'answers'->'global')
  );
end;
$$;

create or replace function public.my_next_classic_response(p_edition bigint default null,p_answer boolean default null)
returns jsonb language sql security definer set search_path='' as $$
  select (case when p_edition is null and p_answer is null then public.my_next_draw_responses()
    else public.my_next_draw_responses('standard',p_edition,p_answer) end)->'standard';
$$;

create or replace function public.admin_next_draw_roster(p_draw_type text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare roster jsonb; edition jsonb;
begin
  if p_draw_type is null or p_draw_type not in ('standard','global') then raise exception 'Type de tirage inconnu.'; end if;
  roster:=public.admin_next_draw_participation();
  edition:=roster->'editions'->p_draw_type;
  return jsonb_build_object('edition',edition,'canCreate',edition<>'null'::jsonb
    and not (p_draw_type='standard' and (roster->>'classicDraft')::boolean),
    'members',(select coalesce(jsonb_agg((m-'answers') || jsonb_build_object('answer',m->'answers'->p_draw_type)),'[]'::jsonb)
      from jsonb_array_elements(roster->'members') m));
end;
$$;

create or replace function public.admin_next_classic_roster()
returns jsonb language sql security definer set search_path='' as $$
  select public.admin_next_draw_roster('standard');
$$;

create or replace function public.save_my_draw_review_and_offer(
  p_entry_id uuid,p_review_title text,p_review text,p_rating numeric,p_best_track text,p_worst_track text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); saved uuid; first_review boolean; cycle bigint; offers jsonb:='{}'::jsonb;
begin
  if actor is null then raise exception 'Connexion membre requise.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,91));
  first_review:=not exists(select 1 from public.member_album_reviews where album_id=p_entry_id::text and member_id=actor);
  saved:=public.save_my_draw_review(p_entry_id,p_review_title,p_review,p_rating,p_best_track,p_worst_track);
  if first_review then
    begin
      perform pg_advisory_xact_lock(85779281);
      select max(participation_cycle) into cycle from private.next_classic_editions;
      if not exists(select 1 from private.next_draw_vote_states(cycle,actor) where state in ('yes','no'))
        and not exists(select 1 from private.next_classic_responses r join private.next_classic_editions e on e.id=r.edition_id
          where e.participation_cycle=cycle and r.member_id=actor and r.offered_at is not null) then
        with offered as (
          insert into private.next_classic_responses (edition_id,member_id,offered_at)
          select e.id,actor,now() from private.next_classic_editions e where e.participation_cycle=cycle and e.locked_at is null
          on conflict (edition_id,member_id) do update set offered_at=excluded.offered_at returning edition_id
        )
        select coalesce(jsonb_object_agg(e.draw_type,e.id),'{}'::jsonb) into offers
        from offered o join private.next_classic_editions e on e.id=o.edition_id;
      end if;
    exception when others then
      raise warning 'La participation au prochain tirage est temporairement indisponible.';
    end;
  end if;
  return jsonb_build_object('id',saved,'offeredEdition',offers->'standard','offers',offers);
end;
$$;

revoke all on function private.next_draw_vote_states(bigint,uuid),
  public.my_next_draw_participation(bigint,boolean),public.admin_next_draw_participation()
  from public,anon,authenticated;
grant execute on function public.my_next_draw_participation(bigint,boolean),public.admin_next_draw_participation() to authenticated;

create or replace function private.create_next_global_draw(
  p_edition bigint, p_people text[], p_proposer text, p_overrides text[]
)
returns integer language plpgsql set search_path = '' as $$
declare edition bigint := private.open_next_draw_edition('global'); draw integer; people text[];
begin
  if edition is null or edition is distinct from p_edition then
    raise exception 'Cette édition globale est déjà clôturée. Recharge la préparation.';
  end if;
  select array_agg(lower(btrim(person))) into people from unnest(p_people) as person;
  if coalesce(cardinality(people), 0) < 2 or exists (
    select 1 from unnest(people) as person where person is null or person = '' or not exists (
      select 1 from public.member_profiles p join auth.users u on u.id = p.id
      where lower(p.username) = person and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
    )
  ) then raise exception 'Sélectionne au moins deux participants disponibles.'; end if;
  if exists (
    select 1 from private.next_draw_vote_states((select participation_cycle from private.next_classic_editions where id=edition)) r
      join public.member_profiles p on p.id = r.member_id
    where r.global_answer = false and lower(p.username) = any(people)
      and not (p.username = any(array_remove(coalesce(p_overrides, '{}'::text[]), null)))
  ) then raise exception 'Un membre sélectionné a répondu Non. Recharge pour confirmer sa participation explicitement.'; end if;

  draw := private.create_existing_global_draw(people, false, 'global', p_proposer, '{}'::text[]);
  update private.next_classic_editions set draw_number = draw, locked_at = now() where id = edition;
  perform private.open_next_draw_edition('global');
  return draw;
end;
$$;

create or replace function private.create_planned_classic_draw(p_edition bigint,p_people text[],p_seed integer,p_pairs jsonb,p_overrides text[])
returns integer language plpgsql set search_path='' as $$
declare edition bigint:=private.open_classic_edition(); plan jsonb; draw integer;
begin
  if edition is null or (p_edition is not null and edition<>p_edition) then
    raise exception 'Un tirage classique est déjà en préparation. Recharge la page.';
  end if;
  if exists(select 1 from private.next_draw_vote_states((select participation_cycle from private.next_classic_editions where id=edition)) r
    join public.member_profiles p on p.id=r.member_id where r.standard_answer=false and p.username=any(p_people)
      and not(p.username=any(array_remove(coalesce(p_overrides,'{}'::text[]),null)))) then
    raise exception 'Un membre sélectionné a répondu Non. Recharge pour confirmer sa participation explicitement.';
  end if;
  plan:=private.plan_classic_draw(p_people,p_seed);
  if p_pairs is not null and plan->'pairs' is distinct from p_pairs then
    raise exception 'Les attributions ont changé. Génère un nouvel aperçu avant de confirmer.';
  end if;
  select greatest(coalesce(max(draw_number),0),6)+1 into draw from public.club_draws;
  insert into public.club_draws(draw_number,participant_usernames,status,avoid_repeated_pairs,draw_type)
    values(draw,array(select username from unnest(p_people) username order by username),'draft',false,'standard');
  insert into public.club_draw_entries(draw_number,position,proposed_by,listened_by,proposed_by_name,listened_by_name)
    select draw,edge.ordinality::integer,proposer.id,listener.id,proposer.username,listener.username
    from jsonb_array_elements(plan->'pairs') with ordinality edge(pair,ordinality)
    join public.member_profiles proposer on proposer.username=edge.pair->>'proposer'
    join public.member_profiles listener on listener.username=edge.pair->>'listener';
  update private.next_classic_editions set draw_number=draw,locked_at=now() where id=edition;
  perform private.open_next_draw_edition('standard');
  return draw;
end;
$$;

-- Only official, live draw verdicts written by their assigned listener qualify.
create function private.active_extra_listening_proposers(p_draw_number integer,p_actor uuid)
returns table(id uuid,username text,name text,avatar_path text)
language sql stable set search_path='' as $$
  with eligible_draw as (
    select d.participant_usernames from public.club_draws d
    join public.member_profiles requester on requester.id=p_actor
    join auth.users actor on actor.id=p_actor
    where d.draw_number=p_draw_number and d.status='published'
      and d.draw_number=(select max(draw_number) from public.club_draws where status='published')
      and lower(requester.username)=any(d.participant_usernames)
      and actor.deleted_at is null and (actor.banned_until is null or actor.banned_until<=now())
  ), official as materialized (
    select e.draw_number,e.listened_by
    from public.club_draw_entries e
    join public.club_draws d on d.draw_number=e.draw_number
    join public.member_album_reviews r on r.album_id=e.id::text and r.member_id=e.listened_by
    where d.status in ('published','locked') and d.draw_type in ('standard','global')
      and nullif(btrim(e.album_title),'') is not null and nullif(btrim(e.album_artist),'') is not null
      and nullif(btrim(r.review),'') is not null and r.rating between 0 and 5 and r.rating*2=trunc(r.rating*2)
  ), recent as (
    select distinct listened_by from official
    where draw_number=p_draw_number or draw_number=(select max(draw_number) from official)
  )
  select p.id,p.username,p.display_name,v.avatar_path
  from eligible_draw d join public.member_profiles p on lower(p.username)=any(d.participant_usernames)
    join recent r on r.listened_by=p.id join auth.users u on u.id=p.id
    left join public.member_public_profiles v on v.id=p.id
  where p.id<>p_actor and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    and not exists(select 1 from public.extra_listening_requests x where x.draw_number=p_draw_number
      and x.requester_id=p_actor and x.proposer_id=p.id and x.status in ('pending_proposal','album_proposed','listening'));
$$;

create function public.pick_active_extra_listening_member(p_draw_number integer)
returns jsonb language sql volatile security definer set search_path='' as $$
  select jsonb_build_object('username',candidate.username,'name',candidate.name,'avatarPath',candidate.avatar_path)
  from private.active_extra_listening_proposers(p_draw_number,(select auth.uid())) candidate
  order by random() limit 1;
$$;

create function public.create_random_extra_listening_request(p_draw_number integer,p_proposer_username text,p_message text default null)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if not exists(
    select 1 from private.active_extra_listening_proposers(p_draw_number,(select auth.uid())) candidate
    where lower(candidate.username)=lower(btrim(p_proposer_username))
  ) then
    raise exception 'Ce membre n’est plus disponible pour le choix aléatoire. Relance le tirage ou choisis un membre manuellement.'
      using errcode='P0019';
  end if;
  return public.create_extra_listening_request(p_draw_number,p_proposer_username,p_message);
end;
$$;

revoke all on function private.active_extra_listening_proposers(integer,uuid),public.pick_active_extra_listening_member(integer),
  public.create_random_extra_listening_request(integer,text,text) from public,anon,authenticated;
grant execute on function public.pick_active_extra_listening_member(integer),
  public.create_random_extra_listening_request(integer,text,text) to authenticated;
