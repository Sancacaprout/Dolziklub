create function public.club_password_recovery_request(p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  recovery jsonb;
  request_id uuid;
  member_id uuid;
  needs_approval boolean := false;
  existing_pending boolean;
  recipient record;
  alerts jsonb := '[]'::jsonb;
  daily_limit integer := coalesce((p_data->>'limit')::integer,0);
begin
  -- Same transaction lock as club_password_recovery. Compare the pending
  -- request before and after the call so duplicates do not trigger alerts.
  perform pg_advisory_xact_lock(309012564);
  select p.id into member_id from public.member_profiles p where p.username=p_data->>'target';
  select exists (
    select 1 from private.member_password_recoveries r
    where r.target_id=member_id and r.address=p_data->>'address' and r.state='pending'
      and r.created_at>now()-interval '24 hours'
  ) into existing_pending;

  recovery := public.club_password_recovery('public_request',p_data);
  if recovery ? 'id' then
    request_id := (recovery->>'id')::uuid;
  elsif recovery is null and not existing_pending then
    select r.id into request_id from private.member_password_recoveries r
    where r.target_id=member_id and r.address=p_data->>'address' and r.state='pending'
      and r.created_at>now()-interval '24 hours'
    order by r.created_at desc limit 1;
    needs_approval := request_id is not null;
  end if;

  begin
    if request_id is not null and not exists (
      select 1 from private.member_password_recovery_audit a
      where a.target_id=member_id and a.outcome='admin_alert_reserved'
        and a.created_at>now()-interval '30 minutes'
    ) then
      for recipient in
        select p.id, c.verified_address
        from private.member_assistance_operators o
        join public.member_profiles p on p.id=o.member_id and p.role='admin'
        join auth.users u on u.id=p.id
        join private.club_email_contacts c on c.member_id=p.id
        where c.verified_at is not null and c.verified_address is not null and not c.withdrawn and not c.suspended
          and not u.is_anonymous and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
        order by p.id
      loop
        exit when not private.club_email_reserve(daily_limit,false);
        alerts := alerts || jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'email',recipient.verified_address));
      end loop;
      if jsonb_array_length(alerts)>0 then
        insert into private.member_password_recovery_audit(request_id,target_id,outcome)
          values(request_id,member_id,'admin_alert_reserved');
      end if;
    end if;
  exception when others then
    -- An alert failure must not roll back the member recovery request.
    alerts := '[]'::jsonb;
    raise warning 'Could not reserve password recovery alerts (%)', sqlstate;
  end;

  return jsonb_build_object('recovery',recovery,'alerts',alerts,'needsApproval',needs_approval);
end;
$$;
revoke all on function public.club_password_recovery_request(jsonb) from public, anon, authenticated;
grant execute on function public.club_password_recovery_request(jsonb) to service_role;
