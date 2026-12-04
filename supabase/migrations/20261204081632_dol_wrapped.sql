-- Wrapped data and storage are accessible exclusively through scoped server calls.
create table private.wrapped_snapshots (
  edition integer not null check (edition >= 2026),
  opening boolean not null,
  cutoff timestamptz not null,
  refreshed_at timestamptz not null default now(),
  finalized boolean not null default false,
  version integer not null,
  payload jsonb not null,
  primary key (edition, opening)
);

create table private.wrapped_preferences (
  edition integer not null check (edition >= 2026),
  member_id uuid not null references public.member_profiles(id) on delete cascade,
  shared boolean not null default false,
  chapter text,
  opened_at timestamptz,
  primary key (edition, member_id)
);

create table private.wrapped_launches (
  edition integer not null,
  member_id uuid not null references public.member_profiles(id) on delete cascade,
  primary key (edition, member_id)
);

create table private.wrapped_repairs (
  edition integer not null,
  actor uuid references public.member_profiles(id) on delete set null,
  reason text not null,
  repaired_at timestamptz not null default now()
);

alter table private.wrapped_snapshots enable row level security;
alter table private.wrapped_preferences enable row level security;
alter table private.wrapped_launches enable row level security;
alter table private.wrapped_repairs enable row level security;
revoke all on private.wrapped_snapshots, private.wrapped_preferences, private.wrapped_launches, private.wrapped_repairs from public, anon, authenticated;

create function private.wrapped_word_count(p_text text)
returns integer language sql immutable set search_path = '' as $$
  select count(*)::integer from regexp_matches(coalesce(p_text,''), '[[:alnum:]]+([’''-][[:alnum:]]+)*', 'g');
$$;
revoke all on function private.wrapped_word_count(text) from public, anon, authenticated;

-- New verdicts keep their publication time. Existing rows remain explicitly undated.
alter table private.jukebox_verdicts add column submitted_at timestamptz;
alter table private.jukebox_verdicts alter column submitted_at set default clock_timestamp();

-- One isolation-consistent read. Review text and anonymous actor names never leave the database.
create function public.wrapped_events(p_from timestamptz, p_until timestamptz, p_static_memes text[])
returns jsonb language sql stable security definer set search_path = '' as $$
with draw_entries as (
  select e.id,
    case when d.draw_type = 'global' then 'global:'||d.draw_number else 'draw:'||e.id end as occurrence,
    d.draw_number as draw, d.draw_type as kind, d.published_at as at,
    case when d.historical_source is null then d.created_at + interval '168 hours' end as deadline,
    coalesce(owner.id,e.proposed_by) as proposer, e.listened_by as listener,
    e.album_title as title, e.album_artist as artist,
    coalesce(l.archive_album_id,e.source_archive_album_id) as archive,
    m.release_year as year, m.genres
  from public.club_draw_entries e
  join public.club_draws d using(draw_number)
  left join private.club_draw_archive_links l on l.entry_id=e.id
  left join public.album_editorial_metadata m on m.draw_entry_id=e.id
  left join public.member_profiles owner on owner.username=d.global_proposer_username and d.draw_type='global'
  where d.status in ('published','locked') and nullif(btrim(e.album_title),'') is not null
    and nullif(btrim(e.album_artist),'') is not null
    and (d.published_at is null or d.published_at < p_until)
), album_verdicts as (
  select e.occurrence, e.id::text as reference, v.member_id as member, v.rating,
    coalesce(v.original_submitted_at,case when v.historical_source is null then v.created_at end) as at,
    e.deadline, private.wrapped_word_count(v.review) as words, 0 as precedence
  from public.member_album_reviews v join draw_entries e on e.id::text=v.album_id
  where v.rating is not null
  union all
  select coalesce(e.occurrence,'archive:'||v.archive_album_id), coalesce(e.id::text,v.archive_album_id),
    v.member_id,v.rating,v.created_at,null,private.wrapped_word_count(v.review),1
  from public.bonus_album_reviews v
  left join lateral (
    select d.* from draw_entries d
    where d.id=v.entry_id or (v.entry_id is null and d.archive=v.archive_album_id)
    order by d.at nulls last,d.draw,d.id
    limit 1
  ) e on true
  where v.rating is not null and (e.id is not null or v.archive_album_id is not null)
), album_valid as (
  select distinct on (occurrence, member) * from album_verdicts
  where at is not null and (p_from is null or at>=p_from) and at<p_until
  order by occurrence,member,precedence,at,reference
), extras as (
  select id,proposer_id as proposer,requester_id as listener,album_title as title,album_artist as artist,
    proposed_at as at,reviewed_at as reviewed,rating,private.wrapped_word_count(review) as words
  from public.extra_listening_requests
  where status in ('album_proposed','listening','reviewed') and proposed_at<p_until
), music as (
  select id,owner_id as proposer,track_id,isrc,metadata->>'title' as title,
    metadata->>'artist' as artist,metadata->>'cover' as cover,private.jukebox_at(slot) as at,
    private.jukebox_at(slot+2) as until
  from private.jukebox_tracks where state='booked' and private.jukebox_at(slot)<p_until
)
select jsonb_build_object(
  'members', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'username',p.username,'at',p.created_at)) from public.member_profiles p where p.created_at<p_until),'[]'),
  'entries', coalesce((select jsonb_agg(to_jsonb(e) order by e.draw,e.id) from draw_entries e),'[]'),
  'albums', coalesce((select jsonb_agg(to_jsonb(v) - 'precedence') from album_valid v),'[]'),
  'extras', coalesce((select jsonb_agg(to_jsonb(e)) from extras e),'[]'),
  'tracks', coalesce((select jsonb_agg(to_jsonb(t)-'until') from music t),'[]'),
  'verdicts', coalesce((select jsonb_agg(jsonb_build_object('occurrence',v.proposal_id,'member',v.member_id,'rating',v.rating,
      'at',v.submitted_at,'window',m.at,'words',private.wrapped_word_count(v.comment)))
    from private.jukebox_verdicts v join music m on m.id=v.proposal_id
    where v.hidden_at is null and (
      (v.submitted_at is not null and v.submitted_at<p_until and (p_from is null or v.submitted_at>=p_from))
      or (v.submitted_at is null and m.at>=coalesce(p_from,'-infinity') and v.updated_at<p_until)
    )),'[]'),
  'memes',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'member',m.created_by,'at',m.created_at,'title',left(m.caption,160)))
    from public.meme_posts m where m.created_at<p_until),'[]'),
  'reactions',coalesce((select jsonb_agg(jsonb_build_object('meme',r.meme_id,'member',r.user_id,'value',r.value,'at',r.created_at))
    from public.meme_reactions r where r.created_at<p_until and (p_from is null or r.created_at>=p_from)
      and (r.meme_id=any(p_static_memes) or exists(select 1 from public.meme_posts m where m.id::text=r.meme_id and m.created_at<p_until))),'[]'),
  'comments',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'meme',c.meme_id,'member',c.author_id,'at',c.created_at))
    from public.meme_comments c where not c.is_anonymous and c.created_at<p_until and (p_from is null or c.created_at>=p_from)
      and (c.meme_id=any(p_static_memes) or exists(select 1 from public.meme_posts m where m.id::text=c.meme_id and m.created_at<p_until))),'[]'),
  'runs',coalesce((select jsonb_agg(jsonb_build_object('member',r.participant_id,'at',r.finished_at))
    from private.wheely_ranked_runs r where r.finished_at<p_until and (p_from is null or r.finished_at>=p_from)),'[]'),
  'records',coalesce((select jsonb_agg(jsonb_build_object('member',r.participant_id,'at',r.record_at,'score',r.best_score))
    from private.wheely_member_records r where r.record_at<p_until and (p_from is null or r.record_at>=p_from)),'[]')
);
$$;

create function public.wrapped_snapshot_meta(p_edition integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('opening',opening,'cutoff',cutoff,'refreshed',refreshed_at,'final',finalized)),'[]')
  from private.wrapped_snapshots where edition=p_edition;
$$;

create function public.wrapped_publish(p_edition integer,p_opening boolean,p_cutoff timestamptz,p_version integer,
  p_payload jsonb,p_repair_actor uuid default null,p_reason text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  opens timestamptz := make_date(p_edition,12,15)::timestamp at time zone 'Europe/Paris';
  ends timestamptz := make_date(p_edition+1,1,1)::timestamp at time zone 'Europe/Paris';
  final boolean := not p_opening and p_cutoff=ends;
begin
  if p_edition<2026 or p_cutoff>now() or p_cutoff<opens or p_cutoff>ends
    or (p_opening and (p_cutoff<>opens or p_repair_actor is not null)) or jsonb_typeof(p_payload)<>'object' then
    raise exception 'Période Wrapped invalide.';
  end if;
  perform pg_advisory_xact_lock(2818,p_edition);
  if p_repair_actor is not null then
    if not final or not exists(select 1 from public.member_profiles where id=p_repair_actor and role='admin')
      or coalesce(char_length(btrim(p_reason)),0) not between 3 and 400
      or not exists(select 1 from private.wrapped_snapshots where edition=p_edition and not opening and finalized) then
      raise exception 'Réparation Wrapped non autorisée.';
    end if;
    insert into private.wrapped_repairs(edition,actor,reason) values(p_edition,p_repair_actor,btrim(p_reason));
  end if;
  insert into private.wrapped_snapshots as s(edition,opening,cutoff,version,finalized,payload)
  values(p_edition,p_opening,p_cutoff,p_version,final,p_payload)
  on conflict (edition,opening) do update set
    cutoff=excluded.cutoff, refreshed_at=now(), version=excluded.version, finalized=excluded.finalized,payload=excluded.payload
  where not s.opening and ((not s.finalized and s.cutoff<excluded.cutoff) or p_repair_actor is not null);
  return found;
end;
$$;

create function public.wrapped_read(p_edition integer,p_actor uuid,p_owner uuid,p_collective boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('cutoff',s.cutoff,'refreshed',s.refreshed_at,'version',s.version,'final',s.finalized,
    'data',case when p_collective then s.payload->'collective' else s.payload->'people'->(p_owner::text) end,
    'progress',case when p_actor=p_owner and not p_collective then jsonb_build_object(
      'shared',coalesce(v.shared,false),'chapter',v.chapter,'opened',v.opened_at is not null) end)
  from private.wrapped_snapshots s
  left join private.wrapped_preferences v on v.edition=s.edition and v.member_id=p_owner
  where s.edition=p_edition and not s.opening
    and now()>=(make_date(p_edition,12,15)::timestamp at time zone 'Europe/Paris')
    and exists(select 1 from public.member_profiles where id=p_actor)
    and (p_collective or p_actor=p_owner or v.shared is true);
$$;

create function public.wrapped_preference(p_edition integer,p_member uuid,p_shared boolean default null,
  p_chapter text default null,p_opened boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from private.wrapped_snapshots where edition=p_edition and not opening
    and payload->'people' ? p_member::text) then raise exception 'Wrapped indisponible.'; end if;
  if p_chapter is not null and length(p_chapter)>50 then raise exception 'Chapitre invalide.'; end if;
  insert into private.wrapped_preferences as pref(edition,member_id,shared,chapter,opened_at)
  values(p_edition,p_member,coalesce(p_shared,false),p_chapter,case when p_opened then now() end)
  on conflict (edition,member_id) do update set shared=coalesce(p_shared,pref.shared),
    chapter=coalesce(p_chapter,pref.chapter),opened_at=coalesce(pref.opened_at,excluded.opened_at);
end;
$$;

create function public.wrapped_notify(p_edition integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if (now() at time zone 'Europe/Paris')::date not between make_date(p_edition,12,15) and make_date(p_edition,12,31)
    then return 0; end if;
  with inserted as (
    insert into private.wrapped_launches(edition,member_id)
    select p_edition,m.id from public.member_profiles m
    join private.wrapped_snapshots s on s.edition=p_edition and not s.opening and s.payload->'people' ? (m.id::text)
    on conflict do nothing returning member_id
  )
  insert into public.member_notifications(recipient_id,kind,title,body,href)
    select member_id,'draw','Ton DOL WRAPPED est disponible','Retrouve tes statistiques musicales et la cérémonie du club.',
      '/wrapped/'||p_edition from inserted;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.wrapped_events(timestamptz,timestamptz,text[]),public.wrapped_snapshot_meta(integer),
  public.wrapped_publish(integer,boolean,timestamptz,integer,jsonb,uuid,text),public.wrapped_read(integer,uuid,uuid,boolean),
  public.wrapped_preference(integer,uuid,boolean,text,boolean),public.wrapped_notify(integer) from public, anon, authenticated;
grant execute on function public.wrapped_events(timestamptz,timestamptz,text[]),public.wrapped_snapshot_meta(integer),
  public.wrapped_publish(integer,boolean,timestamptz,integer,jsonb,uuid,text),public.wrapped_read(integer,uuid,uuid,boolean),
  public.wrapped_preference(integer,uuid,boolean,text,boolean),public.wrapped_notify(integer) to service_role;
