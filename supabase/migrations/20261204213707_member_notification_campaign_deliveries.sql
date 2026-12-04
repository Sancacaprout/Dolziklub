create table private.member_notification_campaign_deliveries (
  campaign text not null,
  recipient_id uuid not null,
  delivered_at timestamptz not null default now(),
  primary key (campaign, recipient_id)
);

alter table private.member_notification_campaign_deliveries enable row level security;
revoke all on private.member_notification_campaign_deliveries from public, anon, authenticated;
