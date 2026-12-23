alter table public.notifications
  add column if not exists category text not null default 'account_services'
  check (category in ('account_services', 'promotions', 'offers_rewards')),
  add column if not exists related_transaction_id uuid references public.transactions(id);

create index if not exists notifications_user_category_idx
  on public.notifications (user_id, category, created_at desc);

comment on column public.notifications.category is
  'account_services: transactions, security, service activity. promotions: discounts/marketing. offers_rewards: referral/loyalty content. Set server-side at insert time, not client-chosen.';
comment on column public.notifications.related_transaction_id is
  'Direct FK to transactions.id so tapping a transaction notification opens the exact receipt via primary-key lookup, regardless of age.';
;
