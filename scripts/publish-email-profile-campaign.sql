-- Run on production after verifying the account section is live.
with audience as (
  select profile.id as recipient_id,
    case
      when contact.verified_address is not null
        and not contact.suspended and not contact.withdrawn then 'verified'
      when contact.pending_address is not null
        or (contact.verified_address is not null and contact.suspended) then 'pending'
      else 'missing'
    end as status
  from public.member_profiles as profile
  join auth.users as account on account.id = profile.id
  left join private.club_email_contacts as contact on contact.member_id = profile.id
  where profile.role in ('member', 'admin')
    and account.deleted_at is null
    and not account.is_anonymous
    and (account.banned_until is null or account.banned_until <= now())
), claimed as (
  insert into private.member_notification_campaign_deliveries (campaign, recipient_id)
  select 'patch34-email-profile-v1', recipient_id from audience
  on conflict (campaign, recipient_id) do nothing
  returning recipient_id
), sent as (
  insert into public.member_notifications (recipient_id, kind, title, body, href)
  select recipient_id, 'task',
    case status
      when 'verified' then 'Ton adresse de notification est prête'
      when 'pending' then 'Vérifie ton adresse de notification'
      else 'Renseigne ton adresse e-mail !'
    end,
    case status
      when 'verified' then 'Ton adresse e-mail est déjà vérifiée. Tu peux consulter tes préférences de notification dans ton compte.'
      when 'pending' then 'Confirme ton adresse e-mail dans ton compte pour recevoir les notifications du DOL ZIKLUB.'
      else 'Ajoute et vérifie ton adresse e-mail dans ton compte pour recevoir les notifications du DOL ZIKLUB et profiter des fonctionnalités associées.'
    end,
    '/compte#notifications-email'
  from claimed join audience using (recipient_id)
  returning recipient_id
)
select count(sent.recipient_id) as sent,
  count(*) - count(sent.recipient_id) as already_processed,
  count(sent.recipient_id) filter (where status = 'missing') as missing,
  count(sent.recipient_id) filter (where status = 'pending') as pending,
  count(sent.recipient_id) filter (where status = 'verified') as verified
from audience left join sent using (recipient_id);
