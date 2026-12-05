create table private.member_password_recoveries (
  id uuid primary key default gen_random_uuid(),
  target_id uuid not null references public.member_profiles(id) on delete cascade,
  address text not null,
  actor_id uuid references public.member_profiles(id) on delete set null,
  needs_approval boolean not null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  sent_at timestamptz,
  state text not null check (state in ('pending','denied','sending','accepted','uncertain','failed','complete','revoked')),
  token_digest text unique check (token_digest ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz,
  lease uuid,
  lease_until timestamptz,
  password_confirmed boolean not null default false,
  tries smallint not null default 0 check (tries between 0 and 5)
);
create index member_password_recoveries_target on private.member_password_recoveries(target_id,created_at desc);
create index member_password_recoveries_sends on private.member_password_recoveries(sent_at) where sent_at is not null;
create table private.member_password_recovery_limits (
  network_key text not null,
  address_key text not null,
  created_at timestamptz not null default now()
);
create index member_password_recovery_limits_time on private.member_password_recovery_limits(created_at);
create table private.member_password_recovery_audit (
  request_id uuid not null references private.member_password_recoveries(id) on delete cascade,
  actor_id uuid references public.member_profiles(id) on delete set null,
  target_id uuid not null,
  outcome text not null,
  created_at timestamptz not null default now()
);
create index member_password_recovery_audit_time on private.member_password_recovery_audit(created_at);
alter table private.member_password_recovery_audit enable row level security;
revoke all on private.member_password_recovery_audit from public, anon, authenticated;
alter table private.member_password_recoveries enable row level security;
alter table private.member_password_recovery_limits enable row level security;
revoke all on private.member_password_recoveries, private.member_password_recovery_limits from public, anon, authenticated;

-- The confirmed contact was verified from an authenticated member account.
-- A real, confirmed Auth address must agree with it before automatic recovery.
create function private.member_recovery_target(p_target uuid)
returns table(id uuid, username text, auth_email text, contact text, recovery_email text, internal_email boolean)
language sql stable set search_path='' as $$
  select p.id,p.username,u.email::text,c.verified_address,
    case when c.verified_at is not null and c.verified_address is not null
      and (domain.internal or (u.email_confirmed_at is not null and lower(u.email)=c.verified_address))
      then c.verified_address end,
    domain.internal
  from public.member_profiles p
  join auth.users u on u.id=p.id
  left join private.club_email_contacts c on c.member_id=p.id
  cross join lateral (select split_part(lower(u.email),'@',2) in ('dolziklub.vercel.app','auth.dolziklub.local')
    or split_part(lower(u.email),'@',2) like '%.local' as internal) domain
  where (p_target is null or p.id=p_target) and p.role='member' and not u.is_anonymous
    and u.email is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    and not exists(select 1 from private.member_assistance_operators o where o.member_id=p.id)
$$;
revoke all on function private.member_recovery_target(uuid) from public, anon, authenticated;

create function private.member_recovery_address_available(p_target uuid,p_address text)
returns boolean language sql stable set search_path='' as $$
  select not exists(select 1 from auth.users u where u.id<>p_target and lower(u.email)=p_address)
    and not exists(select 1 from private.club_email_contacts c where c.member_id<>p_target and lower(c.verified_address)=p_address)
$$;
revoke all on function private.member_recovery_address_available(uuid,text) from public, anon, authenticated;

create function public.club_password_recovery(p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (p_data->>'actor')::uuid;
  request_id uuid := (p_data->>'request')::uuid;
  new_lease uuid := (p_data->>'lease')::uuid;
  destination text := p_data->>'address';
  token text := p_data->>'digest';
  network_hash text := p_data->>'networkKey';
  address_hash text := p_data->>'addressKey';
  outcome text := p_data->>'status';
  candidate record;
  item private.member_password_recoveries%rowtype;
  matched boolean;
begin
  if p_action in ('directory','pending','approve','deny','admin_send','admin_start') and not exists(
    select 1 from public.member_profiles p join private.member_assistance_operators o on o.member_id=p.id
    where p.id=actor and p.role='admin'
  ) then return jsonb_build_object('error','forbidden'); end if;

  if p_action='directory' then
    return coalesce((select jsonb_object_agg(t.username,
      left(split_part(t.recovery_email,'@',1),1)||'•••@'||split_part(t.recovery_email,'@',2))
      from private.member_recovery_target(null) t where t.recovery_email is not null),'{}'::jsonb);
  elsif p_action='pending' then
    return coalesce((select jsonb_agg(q order by q.created_at desc) from (
      select r.id,p.username,r.address,r.state,r.created_at,r.created_at+interval '24 hours' as expires_at
      from private.member_password_recoveries r join public.member_profiles p on p.id=r.target_id
      where r.needs_approval and r.created_at>now()-interval '24 hours'
        and r.state in ('pending','failed','accepted','uncertain') order by r.created_at desc limit 100
    ) q),'[]'::jsonb);
  end if;

  -- Serializes the small recovery queue. External Auth and mail calls happen outside this lock.
  perform pg_advisory_xact_lock(309012564);
  if p_action='public_request' then
    if network_hash is null or network_hash !~ '^[a-f0-9]{64}$' or address_hash is null or address_hash !~ '^[a-f0-9]{64}$' then
      return null;
    end if;
    delete from private.member_password_recovery_limits where created_at<now()-interval '1 day';
    if (select count(*) from private.member_password_recovery_limits l
          where l.network_key=network_hash and l.created_at>now()-interval '1 hour')>=25
      or (select count(*) from private.member_password_recovery_limits l
          where l.address_key=address_hash and l.created_at>now()-interval '1 hour')>=6 then
      return null;
    end if;
    insert into private.member_password_recovery_limits(network_key,address_key) values(network_hash,address_hash);
  end if;

  if p_action in ('public_request','admin_send','admin_start','approve') then
    if p_action='approve' then
      select * into item from private.member_password_recoveries r where r.id=request_id and r.needs_approval
        and r.created_at>now()-interval '24 hours' and (r.lease_until is null or r.lease_until<=now())
        and r.state in ('pending','failed','accepted','uncertain');
      if not found or p_data->'confirmed' is distinct from 'true'::jsonb then return jsonb_build_object('error','expired'); end if;
      select * into candidate from private.member_recovery_target(item.target_id);
      destination := item.address;
    else
      select t.* into candidate from public.member_profiles p
        cross join lateral private.member_recovery_target(p.id) t where p.username=p_data->>'target';
    end if;
    if candidate.id is null then return jsonb_build_object('error','address'); end if;
    if p_action='admin_send' then
      destination := candidate.recovery_email;
      if destination is null or p_data->>'mask' is distinct from
        left(split_part(destination,'@',1),1)||'•••@'||split_part(destination,'@',2) then
        return jsonb_build_object('error','address');
      end if;
    end if;
    if destination is null or length(destination)>254 or destination<>lower(btrim(destination))
       or destination !~ '^[^@[:space:]]+@[^@[:space:]]+\.[a-z]{2,}$'
       or split_part(destination,'@',2) in ('dolziklub.vercel.app','auth.dolziklub.local')
       or split_part(destination,'@',2) like '%.local'
       or not private.member_recovery_address_available(candidate.id,destination) then
      return jsonb_build_object('error','address');
    end if;

    matched := candidate.recovery_email is not distinct from destination;
    if candidate.recovery_email is not null and not matched then return jsonb_build_object('error','address'); end if;
    if not matched and ((candidate.contact is not null and candidate.contact<>destination)
        or (not candidate.internal_email and lower(candidate.auth_email)<>destination)) then
      return jsonb_build_object('error','address');
    end if;
    if p_action='public_request' and not matched then
      if not exists(select 1 from private.member_password_recoveries r
          where r.target_id=candidate.id and r.address=destination and r.created_at>now()-interval '24 hours')
        and (select count(*) from private.member_password_recoveries r
          where r.target_id=candidate.id and r.needs_approval and r.created_at>now()-interval '24 hours')<10 then
        insert into private.member_password_recoveries(target_id,address,needs_approval,state)
          values(candidate.id,destination,true,'pending');
      end if;
      return null;
    end if;
    if p_action='admin_start' and (matched or p_data->'confirmed' is distinct from 'true'::jsonb) then
      return jsonb_build_object('error','address');
    end if;
    if exists(select 1 from private.member_password_recoveries r
         where r.target_id=candidate.id and (r.lease_until>now() or r.sent_at>now()-interval '5 minutes'))
      or (select count(*) from private.member_password_recovery_audit a join private.member_password_recoveries r on r.id=a.request_id
         where r.address=destination and a.outcome='sending' and a.created_at>now()-interval '1 hour')>=3
      or (select count(*) from private.member_password_recovery_audit a
         where a.outcome='sending' and a.created_at>=date_trunc('day',now(),'Europe/Paris'))>=10
      or not private.club_email_reserve(coalesce((p_data->>'limit')::int,0),true) then
      return jsonb_build_object('error','limited');
    end if;
    if token is null or token !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error','input'); end if;

    update private.member_password_recoveries r set state='revoked',token_digest=null
      where r.target_id=candidate.id and r.id is distinct from item.id and r.token_digest is not null;
    if p_action='approve' then
      update private.member_password_recoveries r set state='sending',actor_id=actor,decided_at=now(),
        sent_at=now(),token_digest=token,expires_at=now()+interval '15 minutes',password_confirmed=false,
        lease=null,lease_until=null,tries=0 where r.id=item.id returning id into request_id;
    else
      insert into private.member_password_recoveries(target_id,address,actor_id,needs_approval,decided_at,
        sent_at,state,token_digest,expires_at)
      values(candidate.id,destination,actor,not matched,case when actor is not null then now() end,
        now(),'sending',token,now()+interval '15 minutes') returning id into request_id;
    end if;
    insert into private.member_password_recovery_audit(request_id,actor_id,target_id,outcome)
      values(request_id,actor,candidate.id,'sending');
    return jsonb_build_object('id',request_id,'email',destination);
  elsif p_action='deny' then
    update private.member_password_recoveries r set state='denied',actor_id=actor,decided_at=now(),token_digest=null
    where r.id=request_id and r.needs_approval and r.state in ('pending','failed','accepted','uncertain')
      and r.created_at>now()-interval '24 hours' and (r.lease_until is null or r.lease_until<=now()) returning r.* into item;
    if not found then return to_jsonb(false); end if;
    insert into private.member_password_recovery_audit(request_id,actor_id,target_id,outcome)
      values(item.id,actor,item.target_id,'denied');
    return to_jsonb(true);
  elsif p_action='delivery' and outcome in ('accepted','uncertain','failed') then
    update private.member_password_recoveries r set state=outcome,
      token_digest=case when outcome='failed' then null else r.token_digest end
    where r.id=request_id and r.state='sending' and r.token_digest=token returning r.* into item;
    if not found then return to_jsonb(false); end if;
    insert into private.member_password_recovery_audit(request_id,actor_id,target_id,outcome)
      values(item.id,item.actor_id,item.target_id,outcome);
    return to_jsonb(true);
  elsif p_action='begin' then
    select * into item from private.member_password_recoveries r where r.token_digest=token
      and r.state in ('accepted','uncertain') and r.expires_at>now() and r.tries<5
      and (r.lease_until is null or r.lease_until<=now());
    if not found or new_lease is null or exists(select 1 from private.member_password_recoveries r
      where r.id<>item.id and r.address=item.address and r.lease_until>now()) then return null; end if;
    select * into candidate from private.member_recovery_target(item.target_id);
    if candidate.id is null or not private.member_recovery_address_available(item.target_id,item.address)
      or (item.needs_approval and (item.decided_at is null or item.actor_id is null
         or (candidate.contact is not null and candidate.contact<>item.address)
         or (not candidate.internal_email and lower(candidate.auth_email)<>item.address)))
      or (not item.needs_approval and candidate.recovery_email is distinct from item.address) then
      return null;
    end if;
    update private.member_password_recoveries r set lease=new_lease,lease_until=now()+interval '1 minute',tries=tries+1
      where r.id=item.id;
    return jsonb_build_object('id',item.id,'target',item.target_id,'email',candidate.auth_email);
  elsif p_action in ('release','password_confirmed','complete') then
    select * into item from private.member_password_recoveries r where r.id=request_id and r.lease=new_lease
      and r.lease_until>now() and r.token_digest=token;
    if not found then return to_jsonb(false); end if;
    if p_action='release' then
      update private.member_password_recoveries set lease=null,lease_until=null where id=item.id;
      return to_jsonb(true);
    elsif p_action='password_confirmed' then
      update private.member_password_recoveries set password_confirmed=true where id=item.id;
      return to_jsonb(true);
    end if;
    if not item.password_confirmed then return to_jsonb(false); end if;
    if item.needs_approval then
      if not private.member_recovery_address_available(item.target_id,item.address) then return to_jsonb(false); end if;
      begin
        insert into private.club_email_contacts as c(member_id,verified_address,verified_at,dismissed)
          values(item.target_id,item.address,now(),true)
        on conflict(member_id) do update set verified_address=excluded.verified_address,
          verified_at=coalesce(c.verified_at,excluded.verified_at),pending_address=null,code_hash=null,
          expires_at=null,code_tries=0,withdrawn=false,dismissed=true
        where c.verified_address is null or c.verified_address=excluded.verified_address;
        if not found then return to_jsonb(false); end if;
      exception when unique_violation then return to_jsonb(false);
      end;
    end if;
    update private.member_password_recoveries set state='complete',token_digest=null,lease=null,lease_until=null where id=item.id;
    update private.member_password_recoveries r set state='revoked',token_digest=null
      where r.target_id=item.target_id and r.id<>item.id and r.state in ('pending','sending','accepted','uncertain','failed');
    update private.admin_password_recovery_requests r set token_digest=null
      where r.target_id=item.target_id and r.token_digest is not null;
    insert into private.member_password_recovery_audit(request_id,actor_id,target_id,outcome)
      values(item.id,item.actor_id,item.target_id,'complete');
    return to_jsonb(true);
  end if;
  return jsonb_build_object('error','input');
end;
$$;
revoke all on function public.club_password_recovery(text,jsonb) from public, anon, authenticated;
grant execute on function public.club_password_recovery(text,jsonb) to service_role;
