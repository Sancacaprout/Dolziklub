create table private.next_classic_editions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  draw_number integer,
  locked_at timestamptz,
  check ((draw_number is null)=(locked_at is null))
);
create unique index next_classic_one_open on private.next_classic_editions ((true)) where locked_at is null;
create table private.next_classic_responses (
  edition_id bigint not null references private.next_classic_editions(id) on delete cascade,
  member_id uuid not null references public.member_profiles(id) on delete cascade,
  answer boolean,
  offered_at timestamptz,
  answered_at timestamptz,
  primary key (edition_id,member_id)
);
alter table private.next_classic_editions enable row level security;
alter table private.next_classic_responses enable row level security;
revoke all on table private.next_classic_editions,private.next_classic_responses from public,anon,authenticated;

-- The same lock guards the open edition and draw-number allocation.
create function private.open_classic_edition()
returns bigint language plpgsql set search_path='' as $$
declare edition bigint;
begin
  perform pg_advisory_xact_lock(85779281);
  if exists(select 1 from public.club_draws where draw_type='standard' and status='draft') then return null; end if;
  select id into edition from private.next_classic_editions where locked_at is null;
  if edition is null then insert into private.next_classic_editions default values returning id into edition; end if;
  return edition;
end;
$$;

create function public.my_next_classic_response(p_edition bigint default null,p_answer boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid:=(select auth.uid()); edition bigint; response boolean;
begin
  if not exists(select 1 from public.member_profiles where id=member) then raise exception 'Connexion membre requise'; end if;
  edition:=private.open_classic_edition();
  if p_edition is not null then
    if edition is distinct from p_edition or p_answer is null then raise exception 'La composition de cette édition est déjà verrouillée.'; end if;
    insert into private.next_classic_responses(edition_id,member_id,answer,answered_at)
      values(edition,member,p_answer,now())
      on conflict(edition_id,member_id) do update set answer=excluded.answer,answered_at=excluded.answered_at
      where private.next_classic_responses.answer is distinct from excluded.answer;
  end if;
  select answer into response from private.next_classic_responses where edition_id=edition and member_id=member;
  return jsonb_build_object('edition',edition,'answer',response);
end;
$$;

create function public.save_my_draw_review_and_offer(
  p_entry_id uuid,p_review_title text,p_review text,p_rating numeric,p_best_track text,p_worst_track text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid:=(select auth.uid()); saved uuid; first_review boolean; edition bigint; offered bigint;
begin
  if member is null then raise exception 'Connexion membre requise'; end if;
  perform pg_advisory_xact_lock(hashtextextended(member::text,91));
  first_review:=not exists(select 1 from public.member_album_reviews where album_id=p_entry_id::text and member_id=member);
  saved:=public.save_my_draw_review(p_entry_id,p_review_title,p_review,p_rating,p_best_track,p_worst_track);
  if first_review then
    begin
      edition:=private.open_classic_edition();
      if edition is not null then
        insert into private.next_classic_responses(edition_id,member_id,offered_at) values(edition,member,now())
          on conflict do nothing returning edition_id into offered;
      end if;
    exception when others then
      raise warning 'La préférence du prochain tirage est temporairement indisponible.';
    end;
  end if;
  return jsonb_build_object('id',saved,'offeredEdition',offered);
end;
$$;

create function public.admin_next_classic_roster()
returns jsonb language plpgsql security definer set search_path='' as $$
declare edition bigint;
begin
  perform private.require_draw_admin();
  edition:=private.open_classic_edition();
  return jsonb_build_object('edition',edition,'members',coalesce((
    select jsonb_agg(jsonb_build_object('username',p.username,'name',p.display_name,'answer',r.answer) order by lower(p.display_name),p.username)
    from public.member_profiles p join auth.users u on u.id=p.id
    left join private.next_classic_responses r on r.member_id=p.id and r.edition_id=edition
    where u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
  ),'[]'::jsonb));
end;
$$;

-- A minimum-cost assignment via the Hungarian algorithm, in O(n³).
create function private.classic_min_assignment(cost bigint[][])
returns integer[] language plpgsql immutable set search_path='' as $$
declare n integer:=array_length(cost,1); i integer; j integer; row_idx integer; col integer; next_col integer;
  u bigint[]:=array_fill(0::bigint,array[n+1],array[0]); v bigint[]:=u;
  match integer[]:=array_fill(0,array[n+1],array[0]); way integer[]:=match;
  min_value bigint[]; visited boolean[]; delta bigint; reduced bigint; result integer[]:=array_fill(0,array[n]);
  infinity constant bigint:=9000000000000000;
begin
  for i in 1..n loop
    match[0]:=i; col:=0;
    min_value:=array_fill(infinity,array[n+1],array[0]);
    visited:=array_fill(false,array[n+1],array[0]);
    loop
      visited[col]:=true; row_idx:=match[col]; delta:=infinity; next_col:=0;
      for j in 1..n loop
        if not visited[j] then
          reduced:=cost[row_idx][j]-u[row_idx]-v[j];
          if reduced<min_value[j] then min_value[j]:=reduced; way[j]:=col; end if;
          if min_value[j]<delta then delta:=min_value[j]; next_col:=j; end if;
        end if;
      end loop;
      if next_col=0 then raise exception 'Aucune attribution valide.'; end if;
      for j in 0..n loop
        if visited[j] then u[match[j]]:=u[match[j]]+delta; v[j]:=v[j]-delta;
        else min_value[j]:=min_value[j]-delta; end if;
      end loop;
      col:=next_col;
      exit when match[col]=0;
    end loop;
    loop
      next_col:=way[col]; match[col]:=match[next_col]; col:=next_col;
      exit when col=0;
    end loop;
  end loop;
  for j in 1..n loop result[match[j]]:=j; end loop;
  return result;
end;
$$;

create function private.plan_classic_draw(p_people text[],p_seed integer)
returns jsonb language plpgsql stable set search_path='' as $$
declare people text[]; n integer; n_history integer; max_count integer:=0; max_recent integer:=0; freq integer[][];
  recent integer[][]; costs bigint[][]; assignment integer[]; edges jsonb:='[]'::jsonb; history record;
  i integer; j integer; secondary bigint; primary_cost bigint;
begin
  n:=coalesce(cardinality(p_people),0);
  if n<2 or n>32 then raise exception 'Sélectionne entre 2 et 32 participants.'; end if;
  select array_agg(p.username order by md5(p.username||':'||coalesce(p_seed,0)),p.username) into people
  from public.member_profiles p join auth.users u on u.id=p.id
  where p.username=any(p_people) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now());
  if cardinality(people) is distinct from n then raise exception 'Un participant est inconnu, indisponible ou sélectionné deux fois.'; end if;
  freq:=array_fill(0,array[n,n]); recent:=freq;
  costs:=array_fill(0::bigint,array[n,n]); n_history:=0;
  for history in
    with pairs as (
      select d.draw_number,coalesce(proposer.username,lower(e.proposed_by_name)) as proposer,
        coalesce(listener.username,lower(e.listened_by_name)) as listener
      from public.club_draw_entries e join public.club_draws d using(draw_number)
      left join public.member_profiles proposer on proposer.id=e.proposed_by
      left join public.member_profiles listener on listener.id=e.listened_by
      where d.draw_type='standard' and d.status in ('published','locked')
      union
      select a.draw_number,proposer.username,listener.username from private.tribunal_archive_albums a
      cross join lateral (select min(p.username) username from public.member_profiles p
        where lower(a.proposed_by_name) in (lower(p.username),lower(p.display_name)) having count(*)=1) proposer
      cross join lateral (select min(p.username) username from public.member_profiles p
        where lower(a.listened_by_name) in (lower(p.username),lower(p.display_name)) having count(*)=1) listener
      where not exists(select 1 from public.club_draws known where known.draw_number=a.draw_number and known.draw_type='global')
    ), ranked as (
      select proposer,listener,dense_rank() over(order by coalesce(draw_number,0))::integer as recency
      from pairs where proposer=any(people) and listener=any(people) and proposer<>listener
    )
    select proposer,listener,count(*)::integer as encounters,max(recency) as last_seen from ranked group by proposer,listener
  loop
    i:=array_position(people,history.proposer); j:=array_position(people,history.listener);
    freq[i][j]:=history.encounters; recent[i][j]:=history.last_seen;
    max_count:=greatest(max_count,history.encounters); max_recent:=greatest(max_recent,history.last_seen);
    n_history:=n_history+history.encounters;
  end loop;
  secondary:=n::bigint*max_recent+1;
  primary_cost:=(n::bigint*max_count+1)*secondary;
  for i in 1..n loop
    for j in 1..n loop
      costs[i][j]:=case when i=j then 1000000000000000
        when freq[i][j]=0 then 0 else primary_cost+freq[i][j]*secondary+recent[i][j] end;
    end loop;
  end loop;
  assignment:=private.classic_min_assignment(costs);
  for i in 1..n loop
    j:=assignment[i];
    if i=j then raise exception 'Aucune attribution valide.'; end if;
    edges:=edges||jsonb_build_array(jsonb_build_object('proposer',people[i],'listener',people[j],'repeats',freq[i][j]));
  end loop;
  return jsonb_build_object('pairs',edges,'history',n_history);
end;
$$;

create function public.admin_preview_classic_draw(p_edition bigint,p_people text[],p_seed integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.require_draw_admin();
  if p_edition is null or private.open_classic_edition() is distinct from p_edition then
    raise exception 'Cette édition a déjà été verrouillée. Recharge la préparation.';
  end if;
  return private.plan_classic_draw(p_people,p_seed);
end;
$$;

create function private.create_planned_classic_draw(p_edition bigint,p_people text[],p_seed integer,p_pairs jsonb,p_overrides text[])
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
  return draw;
end;
$$;

create function public.admin_create_next_classic_draw(p_edition bigint,p_people text[],p_seed integer,p_pairs jsonb,p_overrides text[] default '{}')
returns integer language plpgsql security definer set search_path='' as $$
begin
  perform private.require_draw_admin();
  if p_edition is null or jsonb_typeof(p_pairs) is distinct from 'array' then raise exception 'Génère un aperçu avant de confirmer.'; end if;
  return private.create_planned_classic_draw(p_edition,p_people,p_seed,p_pairs,p_overrides);
end;
$$;

-- Keep the current global draw behavior and the old RPC signature.
alter function public.admin_create_club_draw(text[],boolean,text,text,text[]) rename to create_existing_global_draw;
alter function public.create_existing_global_draw(text[],boolean,text,text,text[]) set schema private;
revoke all on function private.create_existing_global_draw(text[],boolean,text,text,text[]) from public,anon,authenticated;

create function public.admin_create_club_draw(
  p_participant_usernames text[],p_avoid_repeated_pairs boolean default true,p_draw_type text default 'standard',
  p_global_proposer_username text default null,p_legacy_forbidden_pairs text[] default '{}'::text[]
)
returns integer language plpgsql security definer set search_path='' as $$
declare kind text:=lower(coalesce(nullif(btrim(p_draw_type),''),'standard'));
begin
  perform private.require_draw_admin();
  if kind='standard' then return private.create_planned_classic_draw(null,p_participant_usernames,0,null,'{}'::text[]); end if;
  if kind<>'global' then raise exception 'Type de tirage inconnu.'; end if;
  perform pg_advisory_xact_lock(85779281);
  return private.create_existing_global_draw(p_participant_usernames,p_avoid_repeated_pairs,kind,p_global_proposer_username,p_legacy_forbidden_pairs);
end;
$$;

create function public.admin_validate_classic_assignments(p_draw integer,p_assignments jsonb,p_allow_reset boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare selected public.club_draws%rowtype; entry record; changed jsonb;
begin
  perform private.require_draw_admin();
  select * into selected from public.club_draws where draw_number=p_draw and status='draft' and draw_type='standard' for update;
  if not found then raise exception 'Seul un brouillon classique peut être modifié.'; end if;
  if jsonb_typeof(p_assignments) is distinct from 'array' or jsonb_array_length(p_assignments)<>cardinality(selected.participant_usernames) then
    raise exception 'Les attributions sont incomplètes.';
  end if;
  if not exists(select 1 from jsonb_to_recordset(p_assignments) x(entry_id uuid,proposer text,listener text)
      left join public.club_draw_entries e on e.id=x.entry_id and e.draw_number=p_draw
      having count(distinct x.entry_id)=cardinality(selected.participant_usernames)
        and count(distinct x.proposer)=cardinality(selected.participant_usernames)
        and count(distinct x.listener)=cardinality(selected.participant_usernames)
        and bool_and(e.id is not null and x.proposer<>x.listener and x.proposer=any(selected.participant_usernames)
          and x.listener=any(selected.participant_usernames))) then
    raise exception 'Les attributions doivent inclure chaque participant une fois de chaque côté.';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into changed
    from jsonb_to_recordset(p_assignments) x(entry_id uuid,proposer text,listener text)
    join public.club_draw_entries e on e.id=x.entry_id
    where x.proposer is distinct from e.proposed_by_name or x.listener is distinct from e.listened_by_name;
  for entry in select * from jsonb_to_recordset(changed) x(entry_id uuid,proposer text,listener text) loop
    perform public.admin_update_club_draw_entry(entry.entry_id,'','',coalesce(p_allow_reset,false));
  end loop;
  for entry in select * from jsonb_to_recordset(changed) x(entry_id uuid,proposer text,listener text) loop
    perform public.admin_update_club_draw_entry(entry.entry_id,entry.proposer,entry.listener,false);
  end loop;
end;
$$;

revoke all on function private.open_classic_edition(),private.classic_min_assignment(bigint[]),private.plan_classic_draw(text[],integer),
  private.create_planned_classic_draw(bigint,text[],integer,jsonb,text[]) from public,anon,authenticated;
revoke all on function public.my_next_classic_response(bigint,boolean),public.save_my_draw_review_and_offer(uuid,text,text,numeric,text,text),
  public.admin_next_classic_roster(),public.admin_preview_classic_draw(bigint,text[],integer),
  public.admin_create_next_classic_draw(bigint,text[],integer,jsonb,text[]),public.admin_create_club_draw(text[],boolean,text,text,text[]),
  public.admin_validate_classic_assignments(integer,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.my_next_classic_response(bigint,boolean),public.save_my_draw_review_and_offer(uuid,text,text,numeric,text,text),
  public.admin_next_classic_roster(),public.admin_preview_classic_draw(bigint,text[],integer),
  public.admin_create_next_classic_draw(bigint,text[],integer,jsonb,text[]),public.admin_create_club_draw(text[],boolean,text,text,text[]),
  public.admin_validate_classic_assignments(integer,jsonb,boolean) to authenticated;
