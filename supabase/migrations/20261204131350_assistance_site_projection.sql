create function public.member_assistance_projection(p_token_hash text,p_section text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  target record;
  active private.member_assistance_sessions%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then return null; end if;
  select s.* into active from private.member_assistance_sessions s
  where s.auth_session_id=private.member_assistance_actor_session()
    and s.actor_id=(select auth.uid()) and s.token_hash=p_token_hash and s.ended_at is null and s.expires_at>now();
  if not found then return null; end if;
  select t.* into target from private.member_assistance_targets() t where t.id=active.target_id;
  if not found then return null; end if;

  case p_section
    when 'identity' then
      return jsonb_build_object('id',target.id,'username',target.username,'name',target.display_name,
        'expiresAt',active.expires_at,'session',active.id,
        'avatarPath',(select p.avatar_path from public.member_public_profiles p where p.id=target.id));
    when 'notifications' then
      return coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from (
        select id,kind,title,body,href,read_at,created_at from public.member_notifications
        where recipient_id=target.id order by created_at desc limit 50
      ) n),'[]'::jsonb);
    when 'reviews' then
      return coalesce((select jsonb_agg(to_jsonb(r)) from (
        select mr.album_id,mr.review_title,mr.review,mr.rating,mr.best_track,mr.worst_track
        from public.member_album_reviews mr
        join public.club_draw_entries e on e.id::text=mr.album_id and e.listened_by=target.id
        join public.club_draws d using(draw_number)
        where mr.member_id=target.id and d.status in ('published','locked')
      ) r),'[]'::jsonb);
    when 'participation' then
      return (
        with cycle as (select max(participation_cycle) as id from private.next_classic_editions)
        select jsonb_build_object('cycle',c.id,'state',coalesce(v.state,'waiting'),'answer',v.answer,
          'editions',(select jsonb_object_agg(e.draw_type,case when e.locked_at is null then e.id end)
            from private.next_classic_editions e where e.participation_cycle=c.id),
          'answers',jsonb_build_object('standard',v.standard_answer,'global',v.global_answer))
        from cycle c left join lateral private.next_draw_vote_states(c.id,target.id) v on true
      );
    when 'extra_listenings' then
      return coalesce((select jsonb_agg(to_jsonb(extra) order by extra.requested_at desc) from (
        select id,draw_number,requester_username,requester_display_name,proposer_username,proposer_display_name,
          message,status,album_title,album_artist,cover_path,cover_source_url,deezer_url,youtube_music_url,
          review_title,review,rating,best_track,worst_track,requested_at,proposed_at,reviewed_at,cancelled_at,updated_at
        from public.extra_listening_requests where requester_id=target.id or proposer_id=target.id
      ) extra),'[]'::jsonb);
    when 'entries' then
      return coalesce((select jsonb_agg(to_jsonb(entry) order by entry.draw_number desc,entry.position) from (
        select e.id,e.draw_number,e.position,e.archive_number,e.updated_at,
          case when e.proposed_by=target.id then e.proposed_by end as proposed_by,
          case when e.listened_by=target.id then e.listened_by end as listened_by,
          e.proposed_by_name,e.listened_by_name,e.album_title,e.album_artist,e.cover_path,e.cover_source_url,e.youtube_music_url
        from public.club_draw_entries e join public.club_draws d using(draw_number)
        where d.status in ('published','locked')
      ) entry),'[]'::jsonb);
    else return null;
  end case;
end;
$$;
revoke all on function public.member_assistance_projection(text,text) from public,anon,authenticated;
grant execute on function public.member_assistance_projection(text,text) to authenticated;
notify pgrst, 'reload schema';
