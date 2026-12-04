create function public.member_assistance_active()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from private.member_assistance_sessions s
    where s.auth_session_id=private.member_assistance_actor_session()
      and s.actor_id=(select auth.uid()) and s.ended_at is null and s.expires_at>now()
  );
$$;
revoke all on function public.member_assistance_active() from public,anon,authenticated;
grant execute on function public.member_assistance_active() to authenticated;

create function public.enforce_member_assistance_read_only()
returns void language plpgsql set search_path='' as $$
begin
  if current_user<>'authenticated' or current_setting('request.method',true) in ('GET','HEAD') then
    return;
  end if;
  if trim(both '/' from current_setting('request.path',true)) in (
    'rpc/member_assistance_available','rpc/member_assistance_start','rpc/member_assistance_end',
    'rpc/member_assistance_read','rpc/member_assistance_extra'
  ) then return; end if;
  if public.member_assistance_active() then
    raise insufficient_privilege using message='Mode assistance en lecture seule.';
  end if;
end;
$$;
revoke all on function public.enforce_member_assistance_read_only() from public,anon,authenticated,service_role;
grant execute on function public.enforce_member_assistance_read_only() to anon,authenticated,service_role;

create policy "Assistance read only: storage insert" on storage.objects as restrictive
  for insert to authenticated with check (not (select public.member_assistance_active()));
create policy "Assistance read only: storage update" on storage.objects as restrictive
  for update to authenticated using (not (select public.member_assistance_active()))
  with check (not (select public.member_assistance_active()));
create policy "Assistance read only: storage delete" on storage.objects as restrictive
  for delete to authenticated using (not (select public.member_assistance_active()));

alter role authenticator set pgrst.db_pre_request='public.enforce_member_assistance_read_only';
notify pgrst, 'reload schema';
notify pgrst, 'reload config';
