alter table private.badge_definitions
  add column narrative text check (char_length(btrim(narrative)) between 4 and 240);

update private.badge_definitions as definition
set description = copy.condition, narrative = copy.narrative
from (values
  ('b01', 'Proposer son premier album au club.', 'Un premier disque posé sur la platine du club.'),
  ('b02', 'Proposer 5 albums différents au club.', 'On sait désormais à qui demander quand la pile de disques s’amenuise.'),
  ('b03', 'Proposer 20 albums différents au club.', 'Au fil des écoutes, tes choix ont rempli tout un rayon.'),
  ('b04', 'Proposer 30 albums différents au club.', 'On pourrait ouvrir un disquaire avec tes seules propositions.'),
  ('b05', 'Avoir proposé 3 albums différents ayant chacun reçu une note d’au moins 4/5.', 'Trois de tes disques ont trouvé leur public au club.'),
  ('b06', 'Avoir proposé un album ayant reçu une note de 1/5 ou moins.', 'Ton disque a laissé un souvenir que le club n’est pas près d’oublier.'),
  ('b07', 'Avoir proposé 3 albums différents ayant chacun reçu une note de 2/5 ou moins.', 'Les notes tombent, mais tu continues à défendre tes découvertes.'),
  ('b08', 'Avoir proposé 3 albums différents ayant chacun reçu la note de 5/5.', 'Trois disques, trois notes parfaites. La grande classe.'),
  ('b09', 'Publier son premier avis sur une écoute officielle.', 'Ton premier verdict rejoint les archives du club.'),
  ('b10', 'Terminer 5 écoutes officielles.', 'Le casque est bien en place et les découvertes s’enchaînent.'),
  ('b11', 'Terminer 20 écoutes officielles.', 'Les rendez-vous d’écoute font désormais partie de tes habitudes.'),
  ('b12', 'Terminer 30 écoutes, tous parcours confondus.', 'Entre les tirages et les bonus, la platine tourne sans relâche.'),
  ('b13', 'Terminer sa première écoute bonus ou supplémentaire.', 'Une fois le programme terminé, tu as remis un disque.'),
  ('b14', 'Terminer 5 écoutes bonus ou supplémentaires.', 'Tu trouves toujours du temps pour un disque de plus.'),
  ('b15', 'Terminer 10 écoutes officielles consécutives dans les délais.', 'D’un tirage au suivant, aucun disque n’est resté sur le bord de la platine.'),
  ('b16', 'Publier 10 avis complets comprenant un titre, un commentaire, une note, le meilleur morceau et le moins apprécié.', 'Tes chroniques racontent l’album jusque dans ses moindres pistes.'),
  ('b17', 'Publier 25 avis complets comprenant un titre, un commentaire, une note, le meilleur morceau et le moins apprécié.', 'Tes chroniques occupent désormais une place à part dans les archives du club.'),
  ('b18', 'Attribuer la note de 5/5 dans 3 avis.', 'Certains disques t’ont touché dès les premières notes.'),
  ('b19', 'Attribuer une note de 1,5/5 ou moins dans 3 avis.', 'Même le refrain le plus accrocheur ne suffit pas à te faire changer d’avis.'),
  ('b20', 'Avoir une moyenne comprise entre 2,9/5 et 3,1/5 inclus, après au moins 10 avis notés.', 'Dans tes notes, enthousiasmes et déceptions s’équilibrent.'),
  ('b21', 'Avoir attribué au moins une note de 5/5 et une note de 1/5.', 'Du coup de cœur au rejet total, tu sais trancher.'),
  ('b22', 'Avoir une moyenne inférieure à 2,5/5 après au moins 10 avis notés.', 'Chez toi, les bonnes notes se méritent.'),
  ('b23', 'Avoir une moyenne supérieure à 3,8/5 après au moins 10 avis notés.', 'Il y a souvent une bonne raison de retourner le disque pour écouter la face B.'),
  ('b24', 'Réussir pour la première fois l’objectif du mini-jeu Wheely qui débloque son thème.', 'Ton premier parcours réussi laisse une trace sur la piste de Wheely.'),
  ('b25', 'Réussir l’objectif du mini-jeu Wheely et débloquer son thème.', 'La piste est à toi. Wheely s’invite désormais dans ta galerie de thèmes.'),
  ('b26', 'Faire partie des membres les plus cités lors d’une édition clôturée du Tribunal.', 'Ton nom est revenu plus souvent que prévu à la barre.'),
  ('b27', 'Publier un avis officiel dans les 24 heures suivant l’attribution de l’album.', 'À peine le disque attribué, ton verdict était déjà publié.'),
  ('b28', 'Publier 3 avis dans les 24 dernières heures avant leur échéance.', 'Tu as rendu tes avis alors que le compte à rebours touchait à sa fin.'),
  ('b29', 'Publier un avis officiel au moins 30 jours après son échéance.', 'Le club croyait le disque oublié. Tu l’as ramené sur la platine.')
) as copy(badge_key, condition, narrative)
where definition.badge_key = copy.badge_key;

-- Only badges already equipped are mirrored in this public table.
alter table public.participant_badge_slots
  add column narrative text,
  add column category text;

update public.participant_badge_slots as equipped
set description = definition.description,
    narrative = definition.narrative,
    category = definition.category
from private.badge_definitions as definition
where definition.badge_key = equipped.badge_key;

create or replace function public.get_my_badge_collection()
returns jsonb language plpgsql security definer set search_path='' as $$
declare caller_id uuid:=(select auth.uid()); snapshot jsonb; payload jsonb;
begin
  if caller_id is null or not exists(select 1 from public.member_public_profiles where id=caller_id) then
    raise exception 'Authentification membre requise';
  end if;
  perform private.evaluate_badges(caller_id,'collection-opened',null,false);
  snapshot:=private.badge_snapshot(caller_id);
  select jsonb_build_object(
    'badges',coalesce(jsonb_agg(jsonb_build_object(
      'key',definition.badge_key,
      'name',case when definition.is_secret and earned.badge_key is null then 'Badge secret' else definition.name end,
      'description',case when definition.is_secret and earned.badge_key is null then 'Condition secrète.' else definition.description end,
      'narrative',case when definition.is_secret and earned.badge_key is null then null else definition.narrative end,
      'imagePath',case when definition.is_secret and earned.badge_key is null then null else definition.image_path end,
      'category',definition.category,'rarity',definition.rarity,'secret',definition.is_secret,
      'state',case when slot.badge_key is not null then 'equipped' when earned.claimed_at is not null then 'claimed'
        when earned.badge_key is not null then 'unlocked_unclaimed' else 'locked' end,
      'unlockedAt',earned.unlocked_at,'claimedAt',earned.claimed_at,'slot',slot.slot,
      'progress',case when definition.is_secret and earned.badge_key is null then null else jsonb_build_object(
        'current',case definition.badge_key
          when 'b01' then snapshot->'proposalCount' when 'b02' then snapshot->'proposalCount' when 'b03' then snapshot->'proposalCount' when 'b04' then snapshot->'proposalCount'
          when 'b05' then snapshot->'proposalGe4Count' when 'b06' then snapshot->'proposalLe1Count' when 'b07' then snapshot->'proposalLe2Count' when 'b08' then snapshot->'proposal5Count'
          when 'b09' then snapshot->'officialCount' when 'b10' then snapshot->'officialCount' when 'b11' then snapshot->'officialCount' when 'b12' then snapshot->'totalCount'
          when 'b13' then snapshot->'extraCount' when 'b14' then snapshot->'extraCount' when 'b15' then snapshot->'onTimeStreak'
          when 'b16' then snapshot->'completeCount' when 'b17' then snapshot->'completeCount' when 'b18' then snapshot->'rating5Count' when 'b19' then snapshot->'ratingLowCount'
          when 'b20' then snapshot->'ratingCount' when 'b21' then to_jsonb((case when(snapshot->>'hasRating5')::boolean then 1 else 0 end)+(case when(snapshot->>'hasRating1')::boolean then 1 else 0 end))
          when 'b22' then snapshot->'ratingCount' when 'b23' then snapshot->'ratingCount'
          when 'b24' then to_jsonb(case when earned.badge_key is null then 0 else 1 end) when 'b25' then to_jsonb(case when earned.badge_key is null then 0 else 1 end)
          when 'b26' then to_jsonb(case when earned.badge_key is null then 0 else 1 end) when 'b27' then snapshot->'expressCount'
          when 'b28' then snapshot->'lastMinuteCount' when 'b29' then snapshot->'revenantCount' end,
        'target',definition.progress_target) end
    ) order by definition.display_order),'[]'::jsonb),
    'equippedCount',count(slot.badge_key),'unclaimedCount',count(*) filter(where earned.badge_key is not null and earned.claimed_at is null)
  ) into payload
  from private.badge_definitions definition
  left join public.participant_badges earned on earned.participant_id=caller_id and earned.badge_key=definition.badge_key
  left join public.participant_badge_slots slot on slot.participant_id=caller_id and slot.badge_key=definition.badge_key
  where definition.active;
  return payload;
end;
$$;
revoke all on function public.get_my_badge_collection() from public,anon;
grant execute on function public.get_my_badge_collection() to authenticated;

create or replace function public.set_my_equipped_badge(p_slot smallint,p_badge_key text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare caller_id uuid:=(select auth.uid()); definition private.badge_definitions%rowtype;
begin
  if caller_id is null then raise exception 'Authentification membre requise'; end if;
  if p_slot not between 1 and 3 then raise exception 'Emplacement invalide'; end if;
  if p_badge_key is null then
    delete from public.participant_badge_slots where participant_id=caller_id and slot=p_slot;
  else
    if not exists(select 1 from public.participant_badges where participant_id=caller_id and badge_key=p_badge_key and claimed_at is not null) then
      raise exception 'Réclame ce badge avant de l’équiper';
    end if;
    select * into definition from private.badge_definitions where badge_key=p_badge_key and active;
    if definition.badge_key is null then raise exception 'Badge indisponible'; end if;
    delete from public.participant_badge_slots where participant_id=caller_id and badge_key=p_badge_key and slot<>p_slot;
    insert into public.participant_badge_slots(participant_id,slot,badge_key,name,description,image_path,rarity,narrative,category)
    values(caller_id,p_slot,p_badge_key,definition.name,definition.description,definition.image_path,definition.rarity,definition.narrative,definition.category)
    on conflict(participant_id,slot) do update set badge_key=excluded.badge_key,equipped_at=now(),
      name=excluded.name,description=excluded.description,image_path=excluded.image_path,rarity=excluded.rarity,
      narrative=excluded.narrative,category=excluded.category;
  end if;
  return public.get_my_badge_collection();
end;
$$;
revoke all on function public.set_my_equipped_badge(smallint,text) from public,anon;
grant execute on function public.set_my_equipped_badge(smallint,text) to authenticated;

-- PostgreSQL requires replacing the function to extend its result columns.
drop function public.get_public_equipped_badges(uuid);
create function public.get_public_equipped_badges(p_participant_id uuid)
returns table(badge_key text,name text,description text,image_path text,rarity text,slot smallint,narrative text,category text)
language sql stable security invoker set search_path='' as $$
  select equipped.badge_key,equipped.name,equipped.description,equipped.image_path,equipped.rarity,equipped.slot,equipped.narrative,equipped.category
  from public.participant_badge_slots equipped where equipped.participant_id=p_participant_id order by equipped.slot;
$$;
revoke all on function public.get_public_equipped_badges(uuid) from public;
grant execute on function public.get_public_equipped_badges(uuid) to anon,authenticated;
