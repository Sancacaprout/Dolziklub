create or replace function public.get_tribunal_results_v3(
  p_session_id bigint default null
)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  payload jsonb;
  question_results jsonb;
  selected_session_id bigint;
  completed_participants integer;
  total_participants integer;
begin
  if caller_id is null or not exists (
    select 1 from public.member_profiles profile where profile.id = caller_id
  ) then
    raise exception 'Authentification membre requise';
  end if;

  -- V2 delegates to the hardened base RPC, which enforces membership and the
  -- caller's completed_at state before returning anonymous aggregates.
  payload := public.get_tribunal_results_v2(p_session_id);
  selected_session_id := nullif(payload #>> '{session,id}', '')::bigint;

  if selected_session_id is null then
    raise exception 'Édition introuvable';
  end if;

  select
    count(*) filter (where participant.completed_at is not null)::integer,
    count(*)::integer
  into completed_participants, total_participants
  from public.tribunal_session_participants participant
  where participant.session_id = selected_session_id;

  -- Attach the phrases only after the existing results access check. Sorting
  -- and grouping use the content and the target, never the source response.
  select coalesce(jsonb_agg(
    case when question.type in ('member_text', 'text') then
      item.value || jsonb_build_object('textResults', jsonb_build_object(
        'template', case when question.type = 'member_text' then question.config ->> 'template' end,
        'answers', phrases.answers,
        'unavailable', (item.value ->> 'totalVotes')::integer - phrases.votes
      ))
    else item.value end order by item.ordinality
  ), '[]'::jsonb)
  into question_results
  from jsonb_array_elements(payload -> 'questions') with ordinality as item(value, ordinality)
  join public.tribunal_questions question
    on question.session_id = selected_session_id and question.id = (item.value ->> 'id')::bigint
  left join lateral (
    select coalesce(jsonb_agg(jsonb_build_object(
      'targetName', grouped.target_name,
      'text', grouped.text,
      'votes', grouped.votes
    ) order by grouped.votes desc, grouped.target_name, grouped.text), '[]'::jsonb) as answers,
      coalesce(sum(grouped.votes), 0)::integer as votes
    from (
      select case when question.type = 'member_text' then target.display_name end as target_name,
        response.free_text as text, count(*)::integer as votes
      from public.tribunal_responses response
      left join public.member_profiles target on target.id = response.target_participant_id
      where question.type in ('member_text', 'text')
        and response.session_id = selected_session_id
        and response.question_id = question.id
        and not response.is_hidden
        and response.free_text ~ '[^[:space:]]'
      group by 1, 2
    ) grouped
  ) phrases on true;

  payload := jsonb_set(payload, '{questions}', question_results);

  return jsonb_set(
    payload,
    '{progress}',
    jsonb_build_object(
      'completedParticipants', completed_participants,
      'totalParticipants', total_participants,
      'isComplete', total_participants > 0
        and completed_participants = total_participants
    ),
    true
  );
end;
$$;

create or replace function public.get_wheely_club_results()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with ranked as (
    select score.participant_id, profile.display_name, profile.username, score.best_score, score.record_at,
           rank() over (order by score.best_score desc) as rank
    from private.wheely_member_records score
    join public.member_profiles profile on profile.id = score.participant_id
  ), leaders as (
    select * from ranked order by rank, record_at, participant_id limit 5
  )
  select jsonb_build_object(
    'leaders', coalesce((select jsonb_agg(jsonb_build_object(
      'name', leaders.display_name, 'score', leaders.best_score, 'rank', leaders.rank,
      'username', leaders.username,
      'isCurrent', coalesce(leaders.participant_id = (select auth.uid()), false)
    ) order by leaders.rank, leaders.record_at, leaders.participant_id) from leaders), '[]'::jsonb),
    'personal', (select jsonb_build_object('score', ranked.best_score, 'rank', ranked.rank, 'recordAt', ranked.record_at)
      from ranked where ranked.participant_id = (select auth.uid())),
    'successes', coalesce((select jsonb_agg(jsonb_build_object(
      'name', profile.display_name, 'completedAt', reward.unlocked_at, 'score', score.best_score
    ) order by reward.unlocked_at, profile.display_name)
      from public.participant_achievements reward
      join public.member_profiles profile on profile.id = reward.participant_id
      left join private.wheely_member_records score on score.participant_id = reward.participant_id
      where reward.achievement_key = 'wheely-theme'), '[]'::jsonb),
    'rider', case when (select auth.uid()) is not null then exists (
      select 1 from public.participant_badges badge
      where badge.participant_id = (select auth.uid()) and badge.badge_key = 'b25'
    ) end
  )
$$;
