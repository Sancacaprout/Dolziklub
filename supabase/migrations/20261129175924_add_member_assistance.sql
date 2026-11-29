create table private.member_assistance_operators (
  member_id uuid primary key references public.member_profiles(id) on delete cascade
);

-- Bind the current club accounts by ID. Future role grants or renames do not grant assistance.
insert into private.member_assistance_operators(member_id)
select id from public.member_profiles where username in ('thomas','dod') and role='admin';

create table private.member_assistance_sessions (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  target_id uuid not null check (target_id <> actor_id),
  auth_session_id uuid not null,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  reason text not null check (char_length(btrim(reason)) between 4 and 160),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '30 minutes',
  last_read_at timestamptz,
  reads integer not null default 0,
  ended_at timestamptz,
  end_reason text check (end_reason in ('exited','expired','unavailable'))
);
create unique index member_assistance_one_active_per_auth_session on private.member_assistance_sessions(auth_session_id)
  where ended_at is null;
create index member_assistance_audit_actor on private.member_assistance_sessions(actor_id,started_at desc);

alter table private.member_assistance_operators enable row level security;
alter table private.member_assistance_sessions enable row level security;
revoke all on table private.member_assistance_operators,private.member_assistance_sessions from public,anon,authenticated;

create function private.member_assistance_actor_session()
returns uuid language sql stable set search_path='' as $$
  select s.id from auth.sessions s
  join auth.users u on u.id=s.user_id
  join public.member_profiles p on p.id=u.id
  join private.member_assistance_operators operator on operator.member_id=p.id
  where s.user_id=(select auth.uid()) and s.id::text=(select auth.jwt()->>'session_id')
    and p.role='admin' and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    and (s.not_after is null or s.not_after>now());
$$;

create function private.member_assistance_targets()
returns table(id uuid,username text,display_name text)
language sql stable set search_path='' as $$
  select p.id,p.username,p.display_name from public.member_profiles p join auth.users u on u.id=p.id
  where p.role='member' and p.id<>(select auth.uid()) and u.deleted_at is null
    and (u.banned_until is null or u.banned_until<=now())
    and not exists(select 1 from private.member_assistance_operators operator where operator.member_id=p.id);
$$;
revoke all on function private.member_assistance_actor_session(),private.member_assistance_targets() from public,anon,authenticated;

create function public.member_assistance_available()
returns jsonb language sql stable security definer set search_path='' as $$
  select case when private.member_assistance_actor_session() is null then jsonb_build_object('allowed',false,'targets','[]'::jsonb)
    else jsonb_build_object('allowed',true,'targets',coalesce((select jsonb_agg(target.username) from private.member_assistance_targets() target),'[]'::jsonb)) end;
$$;

create function public.member_assistance_start(p_target text,p_reason text,p_token_hash text)
returns text language plpgsql security definer set search_path='' as $$
declare login_id uuid:=private.member_assistance_actor_session(); actor uuid:=(select auth.uid()); target uuid;
begin
  if login_id is null then return 'forbidden'; end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 4 and 160
    or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then return 'invalid'; end if;
  select t.id into target from private.member_assistance_targets() t where t.username=p_target;
  if target is null then return 'target'; end if;
  update private.member_assistance_sessions set ended_at=expires_at,end_reason='expired'
    where auth_session_id=login_id and ended_at is null and expires_at<=now();
  insert into private.member_assistance_sessions(actor_id,target_id,auth_session_id,reason,token_hash)
    values(actor,target,login_id,btrim(p_reason),p_token_hash)
    on conflict (auth_session_id) where ended_at is null do nothing;
  return case when found then 'started' else 'active' end;
end;
$$;

create function public.member_assistance_end()
returns void language sql security definer set search_path='' as $$
  update private.member_assistance_sessions set ended_at=least(now(),expires_at),
    end_reason=case when expires_at<=now() then 'expired' else 'exited' end
    where actor_id=(select auth.uid()) and auth_session_id::text=(select auth.jwt()->>'session_id')
      and ended_at is null;
$$;

create function public.member_assistance_read(p_token_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare login_id uuid:=private.member_assistance_actor_session(); session private.member_assistance_sessions%rowtype;
  member record;
begin
  if login_id is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then return null; end if;
  select * into session from private.member_assistance_sessions
    where actor_id=(select auth.uid()) and auth_session_id=login_id and token_hash=p_token_hash and ended_at is null for update;
  if not found then return null; end if;
  if session.expires_at<=now() then
    update private.member_assistance_sessions set ended_at=expires_at,end_reason='expired' where id=session.id;
    return null;
  end if;
  select * into member from private.member_assistance_targets() target where target.id=session.target_id;
  if not found then
    update private.member_assistance_sessions set ended_at=now(),end_reason='unavailable' where id=session.id;
    return null;
  end if;
  update private.member_assistance_sessions set reads=reads+1,last_read_at=now() where id=session.id;
  return jsonb_build_object(
    'name',member.display_name,'username',member.username,'expiresAt',session.expires_at,
    'profile',(select jsonb_build_object('bio',p.bio,'theme',p.profile_theme,'updatedAt',p.updated_at,'hasAvatar',p.avatar_path is not null)
      from public.member_public_profiles p where p.id=session.target_id),
    'wheely',exists(select 1 from public.participant_achievements a where a.participant_id=session.target_id and a.achievement_key='wheely-theme'),
    'badges',coalesce((select jsonb_agg(jsonb_build_object('slot',s.slot,'name',s.name) order by s.slot)
      from public.participant_badge_slots s where s.participant_id=session.target_id),'[]'),
    'unread',(select count(*) from public.member_notifications n where n.recipient_id=session.target_id and n.read_at is null),
    'drawTasks',coalesce((select jsonb_agg(jsonb_build_object('draw',task.draw_number,'title',task.album_title,
      'artist',task.album_artist,'kind',task.kind,'complete',task.complete) order by task.draw_number desc,task.kind)
      from (select d.draw_number,e.album_title,e.album_artist,step.kind,
        case when step.kind='proposal' then e.album_title is not null and e.album_artist is not null
          else exists(select 1 from public.member_album_reviews r where r.member_id=session.target_id and r.album_id=e.id::text)
        end as complete
        from public.club_draws d join public.club_draw_entries e using(draw_number)
        cross join lateral (values ('proposal',e.proposed_by),('review',e.listened_by)) step(kind,member_id)
        where d.status='published' and step.member_id=session.target_id
          and (step.kind<>'proposal' or d.draw_type<>'global'
            or e.position=(select min(p.position) from public.club_draw_entries p where p.draw_number=d.draw_number and p.proposed_by=session.target_id))
        order by d.draw_number desc,e.position limit 12) task),'[]'),
    'reviews',coalesce((select jsonb_agg(jsonb_build_object('draw',review.draw_number,'title',review.album_title,
      'artist',review.album_artist,'rating',review.rating,'updatedAt',review.updated_at) order by review.updated_at desc)
      from (select e.draw_number,e.album_title,e.album_artist,r.rating,r.updated_at from public.member_album_reviews r
        left join public.club_draw_entries e on e.id::text=r.album_id
        where r.member_id=session.target_id order by r.updated_at desc limit 5) review),'[]')
  );
end;
$$;

revoke all on function public.member_assistance_available(),public.member_assistance_start(text,text,text),
  public.member_assistance_end(),public.member_assistance_read(text) from public,anon,authenticated;
grant execute on function public.member_assistance_available(),public.member_assistance_start(text,text,text),
  public.member_assistance_end(),public.member_assistance_read(text) to authenticated;
