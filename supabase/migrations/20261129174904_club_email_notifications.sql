create table private.club_email_settings (
  singleton boolean primary key default true check (singleton),
  enabled_at timestamptz,
  late_days smallint not null default 3 check (late_days between 3 and 30),
  cron_started timestamptz,
  cron_finished timestamptz,
  cron_result text
);
insert into private.club_email_settings default values;

revoke update on public.member_notifications from authenticated;
grant update(read_at) on public.member_notifications to authenticated;

create table private.club_email_contacts (
  member_id uuid primary key references public.member_profiles(id) on delete cascade,
  verified_address text unique,
  verified_at timestamptz,
  pending_address text,
  code_hash bytea,
  expires_at timestamptz,
  code_tries smallint not null default 0 check (code_tries between 0 and 5),
  last_code_at timestamptz,
  preferences text[] not null default '{}',
  suspended boolean not null default false,
  withdrawn boolean not null default false,
  dismissed boolean not null default false,
  check (preferences <@ array['proposal','album','global','verdict','j3','j1','late','extra_request','extra_album','update'])
);

create table private.club_email_codes (
  member_id uuid not null references public.member_profiles(id) on delete cascade,
  address_key text not null,
  created_at timestamptz not null default now()
);
create index club_email_codes_member_time on private.club_email_codes(member_id,created_at);
create index club_email_codes_address_time on private.club_email_codes(address_key,created_at);

create table private.club_email_budget (
  day date primary key,
  attempts integer not null,
  non_code_attempts integer not null
);

create table private.club_email_outbox (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.member_profiles(id) on delete cascade,
  kind text not null check (kind in ('draw','proposal','album','global','verdict','j3','j1','late','extra_request','extra_album','update','test')),
  ref text not null,
  occurrence text not null default '',
  created_at timestamptz not null default now(),
  next_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  attempts smallint not null default 0 check (attempts between 0 and 4),
  status text not null default 'pending' check (status in ('pending','processing','accepted','temporary','failed','cancelled','uncertain')),
  dispatch uuid,
  provider_id text,
  result_code integer,
  unique (member_id,kind,ref,occurrence)
);
create index club_email_outbox_ready on private.club_email_outbox(next_at,id) where status in ('pending','temporary');
create index club_email_outbox_dispatch on private.club_email_outbox(dispatch) where dispatch is not null;
create index club_email_outbox_history on private.club_email_outbox(created_at desc);

create table private.club_email_audit (
  id bigint generated always as identity primary key,
  actor_id uuid references public.member_profiles(id) on delete set null,
  action text not null,
  created_at timestamptz not null default now()
);

alter table private.club_email_settings enable row level security;
alter table private.club_email_contacts enable row level security;
alter table private.club_email_codes enable row level security;
alter table private.club_email_budget enable row level security;
alter table private.club_email_outbox enable row level security;
alter table private.club_email_audit enable row level security;
revoke all on table private.club_email_settings, private.club_email_contacts, private.club_email_codes,
  private.club_email_budget, private.club_email_outbox, private.club_email_audit from public,anon,authenticated;

create function private.club_email_reserve(p_limit integer,p_code boolean)
returns boolean language plpgsql set search_path='' as $$
declare accepted boolean; local_day date := (now() at time zone 'Europe/Paris')::date;
begin
  p_limit := least(greatest(p_limit,0),100);
  if p_limit = 0 or (not p_code and p_limit <= 1) then return false; end if;
  insert into private.club_email_budget as budget(day,attempts,non_code_attempts)
    values(local_day,1,case when p_code then 0 else 1 end)
  on conflict(day) do update set attempts=budget.attempts+1,
    non_code_attempts=budget.non_code_attempts+excluded.non_code_attempts
  where budget.attempts < p_limit
    and (p_code or budget.non_code_attempts < p_limit-least(20,greatest(1,p_limit/5)))
  returning true into accepted;
  return coalesce(accepted,false);
end;
$$;
revoke all on function private.club_email_reserve(integer,boolean) from public,anon,authenticated;

create function public.club_email_member(p_member uuid,p_action text,p_data jsonb default '{}')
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
      if jsonb_array_length(p_data->'preferences')>10 or exists(
        select 1 from jsonb_array_elements_text(p_data->'preferences') item
        where item is null or item not in ('proposal','album','global','verdict','j3','j1','late','extra_request','extra_album','update')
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
revoke all on function public.club_email_member(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.club_email_member(uuid,text,jsonb) to service_role;

create function private.club_email_enroll(p_member uuid,p_kind text,p_ref text,p_occurrence text default '')
returns void language sql set search_path='' as $$
  insert into private.club_email_outbox(member_id,kind,ref,occurrence)
  select p_member,p_kind,p_ref,p_occurrence
  where p_member is not null and exists(select 1 from private.club_email_settings where enabled_at is not null)
  on conflict(member_id,kind,ref,occurrence) do nothing;
$$;

create function private.club_email_capture()
returns trigger language plpgsql security definer set search_path='' as $$
declare member uuid; kind text;
begin
  if not exists(select 1 from private.club_email_settings where enabled_at is not null) then return new; end if;
  if tg_table_name='club_draws' then
    if new.status='published' and (tg_op='INSERT' or old.status is distinct from 'published') then
      for member in select profile.id from public.member_profiles profile
        where lower(profile.username) in (select lower(name) from unnest(new.participant_usernames) name)
      loop
        perform private.club_email_enroll(member,'draw',new.draw_number::text);
      end loop;
      perform private.club_email_enroll(entry.listened_by,case when new.draw_type='global' then 'global' else 'album' end,entry.id::text)
      from public.club_draw_entries entry where entry.draw_number=new.draw_number
        and nullif(btrim(entry.album_title),'') is not null and nullif(btrim(entry.album_artist),'') is not null;
    end if;
  elsif tg_table_name='club_draw_entries' then
    select case when draw_type='global' then 'global' else 'album' end into kind
    from public.club_draws where draw_number=new.draw_number and status='published';
    if kind is not null then
      if nullif(btrim(new.album_title),'') is not null and nullif(btrim(new.album_artist),'') is not null
        and (tg_op='INSERT' or old.album_title is null or old.album_artist is null or old.listened_by is distinct from new.listened_by) then
        perform private.club_email_enroll(new.listened_by,kind,new.id::text);
      elsif new.proposed_by is not null and (new.album_title is null or new.album_artist is null)
        and not exists (select 1 from private.club_email_outbox where kind='draw' and ref=new.draw_number::text and member_id=new.proposed_by) then
        perform private.club_email_enroll(new.proposed_by,'proposal',new.id::text);
      end if;
    end if;
  elsif tg_table_name='extra_listening_requests' then
    if tg_op='INSERT' and new.status='pending_proposal' then
      perform private.club_email_enroll(new.proposer_id,'extra_request',new.id::text);
    elsif tg_op='UPDATE' and new.status='album_proposed' and old.status='pending_proposal' then
      perform private.club_email_enroll(new.requester_id,'extra_album',new.id::text,extract(epoch from new.proposed_at)::text);
    end if;
  end if;
  return new;
exception when others then
  raise warning 'La notification e-mail du club sera traitée séparément';
  return new;
end;
$$;
revoke all on function private.club_email_enroll(uuid,text,text,text),private.club_email_capture() from public,anon,authenticated;

create trigger club_email_draw after insert or update of status on public.club_draws
  for each row execute function private.club_email_capture();
create trigger club_email_entry after insert or update of album_title,album_artist,listened_by,proposed_by on public.club_draw_entries
  for each row execute function private.club_email_capture();
create trigger club_email_extra after insert or update of status on public.extra_listening_requests
  for each row execute function private.club_email_capture();

create function private.club_email_tasks()
returns table(member_id uuid,ref text,kind text,due timestamptz,title text,artist text)
language sql stable set search_path='' as $$
  select entry.proposed_by,entry.id::text,'proposal',draw.created_at+interval '168 hours',null::text,null::text
  from public.club_draw_entries entry join public.club_draws draw using(draw_number)
  where draw.status='published' and entry.proposed_by is not null and
    (nullif(btrim(entry.album_title),'') is null or nullif(btrim(entry.album_artist),'') is null)
    and (draw.draw_type<>'global' or entry.position=(select min(first_entry.position) from public.club_draw_entries first_entry where first_entry.draw_number=draw.draw_number and first_entry.proposed_by=entry.proposed_by))
  union all
  select entry.listened_by,entry.id::text,'verdict',draw.created_at+interval '168 hours',entry.album_title,entry.album_artist
  from public.club_draw_entries entry join public.club_draws draw using(draw_number)
  where draw.status='published' and entry.listened_by is not null
    and nullif(btrim(entry.album_title),'') is not null and nullif(btrim(entry.album_artist),'') is not null
    and not exists(select 1 from public.member_album_reviews review where review.album_id=entry.id::text and review.member_id=entry.listened_by);
$$;

create function private.club_email_item(p_member uuid,p_kind text,p_ref text,p_occurrence text,p_preferences text[])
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
revoke all on function private.club_email_tasks(),private.club_email_item(uuid,text,text,text,text[]) from public,anon,authenticated;

create function private.club_email_reminders(p_member uuid default null,p_manual boolean default false)
returns integer language plpgsql set search_path='' as $$
declare changed integer;
begin
  insert into private.club_email_outbox(member_id,kind,ref,occurrence)
  select task.member_id,stage.kind,task.ref,task.kind||':'||extract(epoch from task.due)::bigint||
    case when stage.kind='late' then ':'||(now() at time zone 'Europe/Paris')::date else '' end
  from private.club_email_tasks() task
  join private.club_email_contacts contact on contact.member_id=task.member_id
  cross join private.club_email_settings settings
  cross join lateral (select case
    when task.due>now()+interval '60 hours' and task.due<=now()+interval '84 hours' then 'j3'
    when task.due>now() and task.due<=now()+interval '24 hours' then 'j1'
    when task.due<=now() and task.due>=greatest(settings.enabled_at,now()-interval '30 days') then 'late'
    end kind) stage
  where settings.enabled_at is not null and contact.verified_address is not null and not contact.suspended and not contact.withdrawn
    and (p_member is null or p_member=task.member_id)
    and (not p_manual or stage.kind is not null)
    and stage.kind=any(contact.preferences)
    and (stage.kind<>'late' or not exists (
      select 1 from private.club_email_outbox prior where prior.member_id=task.member_id and prior.kind='late' and prior.ref=task.ref
        and split_part(prior.occurrence,':',1)=task.kind and prior.created_at>now()-make_interval(days=>settings.late_days)
        and prior.status not in ('cancelled','failed')
    ))
  on conflict(member_id,kind,ref,occurrence) do nothing;
  get diagnostics changed=row_count;
  return changed;
end;
$$;
revoke all on function private.club_email_reminders(uuid,boolean) from public,anon,authenticated;

create function public.club_email_cron(p_finish text default null)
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

create function public.club_email_claim(p_dispatch uuid,p_limit integer,p_immediate boolean default false,p_test_member uuid default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare job private.club_email_outbox%rowtype; c private.club_email_contacts%rowtype; settings private.club_email_settings%rowtype;
begin
  if not pg_try_advisory_xact_lock(501725144) then return false; end if;
  select * into strict settings from private.club_email_settings;
  for job in
    select * from private.club_email_outbox o where status in ('pending','temporary') and next_at<=now()
      and created_at>=now()-interval '4 days'
      and (case when p_test_member is null then kind<>'test' and settings.enabled_at is not null and created_at>=settings.enabled_at
                else kind='test' and member_id=p_test_member end)
      and (not p_immediate or (kind not in ('j3','j1','late') and created_at>=now()-interval '15 minutes' and attempts=0))
    order by next_at,id limit 80 for update skip locked
  loop
    select * into c from private.club_email_contacts where member_id=job.member_id;
    if c.verified_address is null or c.suspended or c.withdrawn
      or private.club_email_item(job.member_id,job.kind,job.ref,job.occurrence,c.preferences) is null then
      update private.club_email_outbox set status='cancelled' where id=job.id;
      continue;
    end if;
    if not private.club_email_reserve(p_limit,false) then return false; end if;
    update private.club_email_outbox o
      set status='processing',dispatch=p_dispatch,last_attempt_at=now(),attempts=attempts+1
      where o.id=job.id or (
        job.kind in ('j3','j1','late') and o.id<>job.id and o.member_id=job.member_id and o.kind in ('j3','j1','late')
        and o.status in ('pending','temporary') and o.next_at<=now() and o.created_at>=greatest(settings.enabled_at,now()-interval '4 days')
        and private.club_email_item(o.member_id,o.kind,o.ref,o.occurrence,c.preferences) is not null
      );
    return true;
  end loop;
  return false;
end;
$$;

create function public.club_email_payload(p_dispatch uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.club_email_contacts%rowtype; batch jsonb; actor uuid; display text; settings private.club_email_settings%rowtype;
begin
  select member_id into actor from private.club_email_outbox where dispatch=p_dispatch and status='processing' limit 1;
  if actor is null then return null; end if;
  select * into c from private.club_email_contacts where member_id=actor;
  select * into strict settings from private.club_email_settings;
  if c.verified_address is null or c.suspended or c.withdrawn then return null; end if;
  select display_name into display from public.member_profiles where id=actor;
  select jsonb_agg(item order by id) into batch
    from (select id,private.club_email_item(actor,kind,ref,occurrence,c.preferences) as item
      from private.club_email_outbox where dispatch=p_dispatch and status='processing'
        and (kind='test' or (settings.enabled_at is not null and created_at>=settings.enabled_at))
    ) as items where item is not null;
  if batch is null then return null; end if;
  update private.club_email_outbox set status='cancelled'
    where dispatch=p_dispatch and status='processing'
    and private.club_email_item(actor,kind,ref,occurrence,c.preferences) is null;
  return jsonb_build_object('address',c.verified_address,'name',display,'items',batch);
end;
$$;

create function public.club_email_result(p_dispatch uuid,p_status text,p_provider text default null,p_code integer default null,p_retry_seconds integer default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_status not in ('accepted','temporary','failed','cancelled','uncertain') then raise exception 'État d’envoi invalide'; end if;
  update private.club_email_outbox
  set status=case when p_status='temporary' and (attempts>=4 or kind='test') then 'failed' else p_status end,
    provider_id=left(p_provider,250),result_code=p_code,
    next_at=case when p_status='temporary' then now()+make_interval(secs=>greatest(coalesce(p_retry_seconds,0),300*(2^(attempts-1))::int)) else next_at end
  where dispatch=p_dispatch and status='processing';
end;
$$;

revoke all on function public.club_email_cron(text),public.club_email_claim(uuid,integer,boolean,uuid),
  public.club_email_payload(uuid),public.club_email_result(uuid,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.club_email_cron(text),public.club_email_claim(uuid,integer,boolean,uuid),
  public.club_email_payload(uuid),public.club_email_result(uuid,text,text,integer,integer) to service_role;

create function public.club_email_admin(p_actor uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare release_id text:=p_data->>'id'; release_title text; recipient_count integer; inserted integer;
  local_day date:=(now() at time zone 'Europe/Paris')::date; state_filter text:=p_data->>'status';
begin
  if not exists(select 1 from public.member_profiles where id=p_actor and role='admin') then
    return jsonb_build_object('error','forbidden');
  end if;
  if p_action='read' then
    return jsonb_build_object(
      'enabled',settings.enabled_at is not null,'lateDays',settings.late_days,'cronStarted',settings.cron_started,
      'cronFinished',settings.cron_finished,'cronResult',settings.cron_result,
      'attempts',coalesce((select attempts from private.club_email_budget where day=local_day),0),
      'acceptedToday',(select count(distinct dispatch) from private.club_email_outbox where status='accepted' and (last_attempt_at at time zone 'Europe/Paris')::date=local_day),
      'pendingCount',(select count(*) from private.club_email_outbox where status in ('pending','temporary','processing')),
      'members',coalesce((
        select jsonb_agg(jsonb_build_object('name',profile.display_name,
          'address',case when coalesce(c.verified_address,c.pending_address) is null then null else left(coalesce(c.verified_address,c.pending_address),1)||'•••@•••' end,
          'state',case when c.withdrawn then 'withdrawn' when c.suspended then 'suspended'
            when c.pending_address is not null then 'pending' when c.verified_address is not null then 'verified' else 'missing' end
        ) order by profile.display_name)
        from public.member_profiles profile left join private.club_email_contacts c on c.member_id=profile.id
      ),'[]'),
      'history',coalesce((select jsonb_agg(jsonb_build_object('type',row.kind,'state',row.status,'attempts',row.attempts,
        'createdAt',row.created_at,'code',row.result_code) order by row.created_at desc) from (
          select * from private.club_email_outbox where created_at>now()-interval '90 days' and (state_filter is null or status=state_filter)
          order by created_at desc,id desc limit 60
        ) row),'[]'),
      'updates',coalesce((select jsonb_agg(jsonb_build_object('id',release.id,'title',release.content->>'title') order by release.published_on desc,release.display_order)
        from (select * from public.site_updates where published_on<=local_day order by published_on desc,display_order limit 20) release),'[]')
    ) from private.club_email_settings settings;
  elsif p_action='configure' then
    update private.club_email_settings set late_days=(p_data->>'lateDays')::smallint,
      enabled_at=case when (p_data->>'enabled')::boolean then coalesce(enabled_at,now()) end;
    if not (p_data->>'enabled')::boolean then
      update private.club_email_outbox set status='cancelled' where status in ('pending','temporary') and kind<>'test';
    end if;
  elsif p_action in ('release-preview','release-send') then
    select content->>'title' into release_title from public.site_updates where id=release_id and published_on<=local_day;
    if release_title is null then return jsonb_build_object('error','unpublished'); end if;
    select count(*) into recipient_count from private.club_email_contacts c where verified_address is not null
      and not c.withdrawn and not c.suspended and 'update'=any(c.preferences)
      and not exists(select 1 from private.club_email_outbox o where o.kind='update' and o.ref=release_id and o.member_id=c.member_id);
    if p_action='release-preview' then return jsonb_build_object('title',release_title,'recipientCount',recipient_count); end if;
    if not exists(select 1 from private.club_email_settings where enabled_at is not null) then return jsonb_build_object('error','disabled'); end if;
    if recipient_count is distinct from (p_data->>'recipientCount')::integer then return jsonb_build_object('error','changed'); end if;
    insert into private.club_email_outbox(member_id,kind,ref)
    select member_id,'update',release_id from private.club_email_contacts
      where verified_address is not null and not withdrawn and not suspended and 'update'=any(preferences)
    on conflict(member_id,kind,ref,occurrence) do nothing;
    get diagnostics inserted=row_count;
  elsif p_action='remind' then
    if not exists(select 1 from private.club_email_settings where enabled_at is not null) then return jsonb_build_object('error','disabled'); end if;
    inserted := private.club_email_reminders(null,true);
  elsif p_action='test' then
    if not exists(select 1 from private.club_email_contacts where member_id=p_actor and verified_address is not null and not suspended and not withdrawn) then
      return jsonb_build_object('error','unverified');
    end if;
    insert into private.club_email_outbox(member_id,kind,ref)
    values(p_actor,'test',date_trunc('hour',now())::text) on conflict(member_id,kind,ref,occurrence) do nothing;
    get diagnostics inserted=row_count;
  else return jsonb_build_object('error','input');
  end if;
  insert into private.club_email_audit(actor_id,action) values(p_actor,p_action);
  return jsonb_build_object('queued',coalesce(inserted,0));
end;
$$;
revoke all on function public.club_email_admin(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.club_email_admin(uuid,text,jsonb) to service_role;

-- These narrow, session-bound operations work while delivery is unconfigured.
create function public.club_email_my_settings(p_action text default 'read',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := (select auth.uid());
begin
  if actor is null or not coalesce(p_action in ('read','dismiss','preferences','withdraw'),false) then
    return jsonb_build_object('error','forbidden');
  end if;
  return public.club_email_member(actor,p_action,p_data);
end;
$$;

create function public.club_email_admin_settings(p_action text default 'read',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := (select auth.uid());
begin
  if actor is null or not coalesce(p_action in ('read','release-preview') or (p_action='configure' and p_data->'enabled'='false'::jsonb),false) then
    return jsonb_build_object('error','forbidden');
  end if;
  return public.club_email_admin(actor,p_action,p_data);
end;
$$;
revoke all on function public.club_email_my_settings(text,jsonb),public.club_email_admin_settings(text,jsonb) from public,anon,authenticated;
grant execute on function public.club_email_my_settings(text,jsonb),public.club_email_admin_settings(text,jsonb) to authenticated;
