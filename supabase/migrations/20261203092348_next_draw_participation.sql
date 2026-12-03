-- Keep every existing classic cycle and response. IDs stay stable.
select pg_advisory_xact_lock(85779281);
alter table private.next_classic_editions
  add column draw_type text not null default 'standard' check (draw_type in ('standard', 'global'));
create unique index next_draw_one_open_per_type on private.next_classic_editions (draw_type) where locked_at is null;
drop index private.next_classic_one_open;

create function private.open_next_draw_edition(p_draw_type text)
returns bigint language plpgsql set search_path = '' as $$
declare edition bigint;
begin
  if p_draw_type is null or p_draw_type not in ('standard', 'global') then
    raise exception 'Type de tirage inconnu.';
  end if;
  perform pg_advisory_xact_lock(85779281);
  select id into edition from private.next_classic_editions
    where draw_type = p_draw_type and locked_at is null;
  if edition is null then
    insert into private.next_classic_editions(draw_type) values (p_draw_type) returning id into edition;
  end if;
  return edition;
end;
$$;

create or replace function private.open_classic_edition()
returns bigint language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(85779281);
  if exists (select 1 from public.club_draws where draw_type = 'standard' and status = 'draft') then
    return null;
  end if;
  return private.open_next_draw_edition('standard');
end;
$$;

select private.open_next_draw_edition('standard'), private.open_next_draw_edition('global');

create function public.my_next_draw_responses(
  p_draw_type text default null, p_edition bigint default null, p_answer boolean default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := (select auth.uid()); edition bigint;
begin
  if not exists (
    select 1 from public.member_profiles p join auth.users u on u.id = p.id
    where p.id = actor and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
  ) then raise exception 'Connexion membre requise.'; end if;
  if p_draw_type is not null or p_edition is not null or p_answer is not null then
    if p_edition is null or p_answer is null then raise exception 'La réponse est incomplète.'; end if;
    edition := private.open_next_draw_edition(p_draw_type);
    if edition is distinct from p_edition then
      raise exception 'Cette édition est clôturée. Recharge les réponses avant de voter.';
    end if;
    insert into private.next_classic_responses as r (edition_id, member_id, answer, answered_at)
    values (edition, actor, p_answer, now())
    on conflict (edition_id, member_id) do update set answer = excluded.answer, answered_at = excluded.answered_at
    where r.answer is distinct from excluded.answer;
  end if;
  return (
    select jsonb_object_agg(e.draw_type, jsonb_build_object('edition', e.id, 'answer', r.answer))
    from private.next_classic_editions e
    left join private.next_classic_responses r on r.edition_id = e.id and r.member_id = actor
    where e.locked_at is null
  );
end;
$$;

create function public.admin_next_draw_roster(p_draw_type text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare edition bigint;
begin
  perform private.require_draw_admin();
  edition := private.open_next_draw_edition(p_draw_type);
  return jsonb_build_object(
    'edition', edition,
    'canCreate', not (p_draw_type = 'standard' and exists (
      select 1 from public.club_draws where draw_type = 'standard' and status = 'draft'
    )),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('username', p.username, 'name', p.display_name, 'answer', r.answer)
        order by lower(p.display_name), p.username)
      from public.member_profiles p join auth.users u on u.id = p.id
      left join private.next_classic_responses r on r.member_id = p.id and r.edition_id = edition
      where u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.save_my_draw_review_and_offer(
  p_entry_id uuid, p_review_title text, p_review text, p_rating numeric, p_best_track text, p_worst_track text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := (select auth.uid()); saved uuid; first_review boolean; offers jsonb := '{}'::jsonb;
begin
  if actor is null then raise exception 'Connexion membre requise.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 91));
  first_review := not exists (
    select 1 from public.member_album_reviews where album_id = p_entry_id::text and member_id = actor
  );
  saved := public.save_my_draw_review(p_entry_id, p_review_title, p_review, p_rating, p_best_track, p_worst_track);
  if first_review then
    begin
      perform pg_advisory_xact_lock(85779281);
      with offered as (
        insert into private.next_classic_responses as r (edition_id, member_id, offered_at)
        select id, actor, now() from private.next_classic_editions where locked_at is null
        on conflict (edition_id, member_id) do update set offered_at = excluded.offered_at
        where r.answer is null and r.offered_at is null
        returning edition_id
      )
      select coalesce(jsonb_object_agg(e.draw_type, e.id), '{}'::jsonb) into offers
      from offered o join private.next_classic_editions e on e.id = o.edition_id;
    exception when others then
      raise warning 'Les préférences du prochain tirage sont temporairement indisponibles.';
    end;
  end if;
  return jsonb_build_object('id', saved, 'offeredEdition', offers->'standard', 'offers', offers);
end;
$$;

create function private.create_next_global_draw(
  p_edition bigint, p_people text[], p_proposer text, p_overrides text[]
)
returns integer language plpgsql set search_path = '' as $$
declare edition bigint := private.open_next_draw_edition('global'); draw integer; people text[];
begin
  if edition is distinct from p_edition then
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
    select 1 from private.next_classic_responses r join public.member_profiles p on p.id = r.member_id
    where r.edition_id = edition and r.answer = false and lower(p.username) = any(people)
      and not (p.username = any(array_remove(coalesce(p_overrides, '{}'::text[]), null)))
  ) then raise exception 'Un membre sélectionné a répondu Non. Recharge pour confirmer sa participation explicitement.'; end if;

  draw := private.create_existing_global_draw(people, false, 'global', p_proposer, '{}'::text[]);
  update private.next_classic_editions set draw_number = draw, locked_at = now() where id = edition;
  perform private.open_next_draw_edition('global');
  return draw;
end;
$$;

create function public.admin_create_next_global_draw(
  p_edition bigint, p_participant_usernames text[], p_global_proposer_username text, p_overrides text[] default '{}'
)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_draw_admin();
  return private.create_next_global_draw(p_edition, p_participant_usernames, p_global_proposer_username, p_overrides);
end;
$$;

-- Older clients still close the matching cycle.
create or replace function public.admin_create_club_draw(
  p_participant_usernames text[], p_avoid_repeated_pairs boolean default true, p_draw_type text default 'standard',
  p_global_proposer_username text default null, p_legacy_forbidden_pairs text[] default '{}'::text[]
)
returns integer language plpgsql security definer set search_path = '' as $$
declare kind text := lower(coalesce(nullif(btrim(p_draw_type), ''), 'standard'));
begin
  perform private.require_draw_admin();
  if kind = 'standard' then
    return private.create_planned_classic_draw(null, p_participant_usernames, 0, null, '{}'::text[]);
  end if;
  if kind <> 'global' then raise exception 'Type de tirage inconnu.'; end if;
  return private.create_next_global_draw(private.open_next_draw_edition('global'),
    p_participant_usernames, p_global_proposer_username, '{}'::text[]);
end;
$$;

revoke all on function private.open_next_draw_edition(text), private.create_next_global_draw(bigint,text[],text,text[])
  from public, anon, authenticated;
revoke all on function public.my_next_draw_responses(text,bigint,boolean), public.admin_next_draw_roster(text),
  public.admin_create_next_global_draw(bigint,text[],text,text[]) from public, anon, authenticated;
grant execute on function public.my_next_draw_responses(text,bigint,boolean), public.admin_next_draw_roster(text),
  public.admin_create_next_global_draw(bigint,text[],text,text[]) to authenticated;

create or replace function private.create_planned_classic_draw(p_edition bigint,p_people text[],p_seed integer,p_pairs jsonb,p_overrides text[])
returns integer language plpgsql set search_path='' as $$
declare edition bigint:=private.open_classic_edition(); plan jsonb; draw integer;
begin
  if edition is null or (p_edition is not null and edition<>p_edition) then
    raise exception 'Un tirage classique est déjà en préparation. Recharge la page.';
  end if;
  if exists(select 1 from private.next_classic_responses r join public.member_profiles p on p.id=r.member_id
    where r.edition_id=edition and r.answer=false and p.username=any(p_people)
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
