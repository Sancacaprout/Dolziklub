alter table private.member_assistance_sessions alter column expires_at set default now()+interval '15 minutes';
update private.member_assistance_sessions set ended_at=least(now(),expires_at),
  end_reason=case when expires_at<=now() then 'expired' else 'unavailable' end where ended_at is null;

create table private.member_assistance_denials (
  actor_id uuid not null,
  auth_session_id uuid not null,
  denied_minute timestamptz not null default date_trunc('minute',now()),
  reason text not null check (reason in ('reauth','target')),
  primary key (auth_session_id,denied_minute,reason)
);
alter table private.member_assistance_denials enable row level security;
revoke all on private.member_assistance_denials from public,anon,authenticated;

create or replace function public.member_assistance_start(p_target text,p_reason text,p_token_hash text)
returns text language plpgsql security definer set search_path='' as $$
declare
  login_id uuid:=private.member_assistance_actor_session();
  actor uuid:=(select auth.uid());
  target uuid;
  minutes integer:=15;
  configured text:=current_setting('app.member_assistance_minutes',true);
begin
  if login_id is null then return 'forbidden'; end if;
  if not exists (
    select 1 from auth.sessions s where s.id=login_id
      and s.created_at >= now()-interval '5 minutes'
  ) or ((select auth.jwt()->'amr') @> '[{"method":"password"}]'::jsonb) is distinct from true then
    insert into private.member_assistance_denials(actor_id,auth_session_id,reason)
      values(actor,login_id,'reauth') on conflict do nothing;
    return 'reauth';
  end if;
  if configured ~ '^[0-9]{1,2}$' then minutes:=greatest(5,least(30,configured::integer)); end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 4 and 160
    or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then return 'invalid'; end if;
  select t.id into target from private.member_assistance_targets() t where t.username=p_target;
  if target is null then
    insert into private.member_assistance_denials(actor_id,auth_session_id,reason)
      values(actor,login_id,'target') on conflict do nothing;
    return 'target';
  end if;
  -- Serialize target switches within the real operator's login session.
  perform 1 from auth.sessions s where s.id=login_id for update;
  if not found then return 'forbidden'; end if;
  update private.member_assistance_sessions set ended_at=least(now(),expires_at),
    end_reason=case when expires_at<=now() then 'expired' else 'exited' end
    where auth_session_id=login_id and ended_at is null;
  insert into private.member_assistance_sessions(actor_id,target_id,auth_session_id,reason,token_hash,expires_at)
    values(actor,target,login_id,btrim(p_reason),p_token_hash,now()+make_interval(mins=>minutes));
  return 'started';
end;
$$;

create function public.member_assistance_extra(p_token_hash text)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'number',extra.draw_number,'title',extra.album_title,'artist',extra.album_artist,
    'status',extra.status,'side',case when extra.requester_id=s.target_id then 'requested' else 'proposing' end,
    'rating',case when extra.status='reviewed' then extra.rating else null end
  ) order by extra.updated_at desc),'[]'::jsonb)
  from private.member_assistance_sessions s
  join private.member_assistance_targets() target on target.id=s.target_id
  cross join lateral (
    select e.draw_number,e.album_title,e.album_artist,e.status,e.requester_id,e.rating,e.updated_at
    from public.extra_listening_requests e
    where (e.requester_id=s.target_id or e.proposer_id=s.target_id) and e.status<>'cancelled'
    order by e.updated_at desc limit 12
  ) extra
  where s.auth_session_id=private.member_assistance_actor_session()
    and s.actor_id=(select auth.uid()) and s.token_hash=p_token_hash and s.ended_at is null and s.expires_at>now();
$$;
revoke all on function public.member_assistance_extra(text) from public,anon,authenticated;
grant execute on function public.member_assistance_extra(text) to authenticated;

create table private.admin_password_recovery_requests (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  target_id uuid not null,
  requested_at timestamptz not null default now(),
  expires_at timestamptz,
  token_digest text unique check (token_digest ~ '^[a-f0-9]{64}$'),
  status text not null default 'reserved'
    check (status in ('reserved','ready','accepted','failed','uncertain','limited','unavailable')),
  consumed_at timestamptz,
  finished_at timestamptz,
  changed_at timestamptz
);
create index admin_password_recovery_target_time on private.admin_password_recovery_requests(target_id,requested_at desc);
create index admin_password_recovery_daily on private.admin_password_recovery_requests(requested_at);
alter table private.admin_password_recovery_requests enable row level security;
revoke all on private.admin_password_recovery_requests from public,anon,authenticated;

-- A verified notification address is only evidence of mailbox control.
-- It must also be the account's current confirmed Auth address.
create function private.admin_recovery_recipients()
returns table(id uuid,username text,email text,masked text)
language sql stable set search_path='' as $$
  select p.id,p.username,u.email::text,
    left(split_part(u.email,'@',1),1)||'•••@'||split_part(u.email,'@',2)
  from public.member_profiles p
  join auth.users u on u.id=p.id
  join private.club_email_contacts c on c.member_id=p.id
  where p.role='member' and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    and u.email_confirmed_at is not null and c.verified_at is not null
    and lower(c.verified_address)=lower(u.email)
    and split_part(lower(u.email),'@',2) not in ('dolziklub.vercel.app','auth.dolziklub.local')
    and split_part(lower(u.email),'@',2) not like '%.local'
    and u.email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[a-zA-Z]{2,}$'
    and not exists(select 1 from private.member_assistance_operators operator where operator.member_id=p.id);
$$;
revoke all on function private.admin_recovery_recipients() from public,anon,authenticated;

create function public.admin_password_recovery(
  p_action text, p_actor uuid default null, p_target text default null,
  p_mask text default null, p_request uuid default null, p_digest text default null,
  p_limit integer default null, p_cooldown integer default null, p_status text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  candidate record;
  target_id uuid;
  request_id uuid;
begin
  if p_action='consume' then
    update private.admin_password_recovery_requests r set consumed_at=now(),token_digest=null
    where r.token_digest=p_digest and r.consumed_at is null and r.expires_at>now()
      and r.status in ('ready','accepted','uncertain')
      and exists (select 1 from private.admin_recovery_recipients() eligible where eligible.id=r.target_id)
    returning r.target_id,r.id into target_id,request_id;
    return case when found then jsonb_build_object('target',target_id,'id',request_id) else null end;
  end if;
  if p_action='changed' then
    update private.admin_password_recovery_requests set changed_at=now()
      where id=p_request and consumed_at is not null and changed_at is null;
    return null;
  end if;
  if not exists (
    select 1 from public.member_profiles p
    join private.member_assistance_operators o on o.member_id=p.id
    where p.id=p_actor and p.role='admin'
  ) then return jsonb_build_object('error','forbidden'); end if;
  if p_action='directory' then
    return coalesce((select jsonb_object_agg(e.username,e.masked) from private.admin_recovery_recipients() e),'{}'::jsonb);
  elsif p_action='reserve' then
    perform pg_advisory_xact_lock(309012563);
    select e.* into candidate from private.admin_recovery_recipients() e where e.username=p_target;
    if not found or p_mask is distinct from candidate.masked then
      insert into private.admin_password_recovery_requests(actor_id,target_id,status,finished_at)
        select p_actor,p.id,'unavailable',now() from public.member_profiles p where p.username=p_target and p.role='member';
      return jsonb_build_object('error','address');
    end if;
    if exists (
      select 1 from private.admin_password_recovery_requests r where r.target_id=candidate.id
        and r.status not in ('limited','unavailable')
        and r.requested_at>now()-make_interval(secs=>least(3600,greatest(60,coalesce(p_cooldown,300))))
    ) or (select count(*) from private.admin_password_recovery_requests r where r.status not in ('limited','unavailable')
        and r.requested_at>=date_trunc('day',now(),'Europe/Paris'))>=10 then
      insert into private.admin_password_recovery_requests(actor_id,target_id,status,finished_at)
        values(p_actor,candidate.id,'limited',now());
      return jsonb_build_object('error','limited');
    end if;
    if not private.club_email_reserve(coalesce(p_limit,0),true) then
      insert into private.admin_password_recovery_requests(actor_id,target_id,status,finished_at)
        values(p_actor,candidate.id,'limited',now());
      return jsonb_build_object('error','limited');
    end if;
    insert into private.admin_password_recovery_requests(actor_id,target_id) values(p_actor,candidate.id)
      returning id into request_id;
    return jsonb_build_object('id',request_id,'email',candidate.email,'target',candidate.id);
  elsif p_action='ready' and p_digest ~ '^[a-f0-9]{64}$' then
    update private.admin_password_recovery_requests r set status='ready',token_digest=p_digest,expires_at=now()+interval '15 minutes'
      where r.id=p_request and r.actor_id=p_actor and r.status='reserved'
        and r.requested_at>now()-interval '1 minute'
        and exists(select 1 from private.admin_recovery_recipients() e where e.id=r.target_id);
    return to_jsonb(found);
  elsif p_action='finish' and p_status in ('accepted','failed','uncertain') then
    update private.admin_password_recovery_requests set status=p_status,finished_at=now(),
      token_digest=case when p_status='failed' then null else token_digest end
      where id=p_request and actor_id=p_actor and status in ('reserved','ready');
    return to_jsonb(found);
  end if;
  return jsonb_build_object('error','invalid');
end;
$$;
revoke all on function public.admin_password_recovery(text,uuid,text,text,uuid,text,integer,integer,text)
  from public,anon,authenticated;
grant execute on function public.admin_password_recovery(text,uuid,text,text,uuid,text,integer,integer,text)
  to service_role;
