-- SunPay multi-provider financial foundation
-- Additive only: retains Flutterwave and existing VTPass flows.
-- No provider credentials are stored in these tables; secrets stay in Edge Function secrets.

create table if not exists public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  account_code text not null unique,
  account_name text not null,
  account_kind text not null check (account_kind in (
    'customer_liability','collections_clearing','operating_cash','provider_float','settlement','fee_revenue'
  )),
  provider text not null default 'internal',
  currency char(3) not null default 'NGN',
  external_reference text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.financial_accounts(account_code,account_name,account_kind,provider,currency) values
 ('CUSTOMER_WALLET_LIABILITY','Customer wallet balances','customer_liability','internal','NGN'),
 ('FLW_COLLECTIONS_CLEARING','Flutterwave collections clearing','collections_clearing','flutterwave','NGN'),
 ('MONNIFY_COLLECTIONS_CLEARING','Monnify collections clearing','collections_clearing','monnify','NGN'),
 ('SUNPAY_OPERATING_CASH','SunPay operating cash','operating_cash','internal','NGN'),
 ('VTPASS_PROVIDER_FLOAT','VTPass provider float','provider_float','vtpass','NGN'),
 ('SUNPAY_FEE_REVENUE','SunPay fee revenue','fee_revenue','internal','NGN')
on conflict (account_code) do nothing;

-- A journal is the immutable accounting event; entries must balance per currency.
create table if not exists public.financial_journals (
  id uuid primary key default gen_random_uuid(),
  journal_reference text not null unique,
  event_type text not null,
  source_provider text not null default 'internal',
  source_reference text,
  description text,
  metadata jsonb not null default '{}'::jsonb,
  posted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.financial_journal_entries (
  id bigint generated always as identity primary key,
  journal_id uuid not null references public.financial_journals(id) on delete restrict,
  account_id uuid not null references public.financial_accounts(id) on delete restrict,
  direction text not null check (direction in ('debit','credit')),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'NGN',
  created_at timestamptz not null default now()
);
create index if not exists idx_financial_entries_journal on public.financial_journal_entries(journal_id);
create index if not exists idx_financial_entries_account_created on public.financial_journal_entries(account_id, created_at desc);

-- Inbound collections only. This does not authorize customer outbound bank transfers.
create table if not exists public.collection_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('flutterwave','monnify','opay','other')),
  provider_account_id text,
  account_number text not null,
  account_name text,
  bank_name text,
  currency char(3) not null default 'NGN',
  status text not null default 'pending' check (status in ('pending','active','suspended','closed')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(provider, account_number),
  unique(provider, provider_account_id)
);
create index if not exists idx_collection_accounts_user on public.collection_accounts(user_id, created_at desc);

create table if not exists public.collection_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  collection_account_id uuid references public.collection_accounts(id) on delete set null,
  provider text not null check (provider in ('flutterwave','monnify','opay','other')),
  provider_transaction_id text not null,
  provider_reference text,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'NGN',
  status text not null default 'pending' check (status in ('pending','successful','failed','reversed','under_review')),
  received_at timestamptz,
  raw_event jsonb not null default '{}'::jsonb,
  journal_id uuid references public.financial_journals(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(provider, provider_transaction_id)
);
create index if not exists idx_collection_payments_user on public.collection_payments(user_id, created_at desc);
create index if not exists idx_collection_payments_status on public.collection_payments(status, created_at desc);

-- Funding requests govern SunPay's own provider float, never customer balances.
create table if not exists public.provider_funding_requests (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('vtpass','flutterwave','monnify','opay','other')),
  source_account_code text not null,
  destination_account_reference text,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'NGN',
  trigger_source text not null default 'manual' check (trigger_source in ('manual','automatic_threshold','scheduled')),
  status text not null default 'requested' check (status in ('requested','approved','processing','completed','rejected','failed','cancelled')),
  approval_required boolean not null default true,
  requested_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  completed_at timestamptz,
  provider_reference text,
  failure_reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_provider_funding_status on public.provider_funding_requests(status, created_at desc);

-- Safe controls: automatic funding may only proceed below the configured ceiling;
-- requests above it must be explicitly approved by an authorized admin service.
create table if not exists public.finance_controls (
  control_key text primary key,
  control_value jsonb not null,
  description text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.finance_controls(control_key, control_value, description) values
 ('provider_float_auto_enabled', 'false'::jsonb, 'Automatic provider-float funding is disabled until bank/provider rails are approved.'),
 ('provider_float_auto_limit_minor', '0'::jsonb, 'Maximum amount allowed for an automatic provider-float funding request, in minor currency units.'),
 ('provider_float_admin_approval_above_limit', 'true'::jsonb, 'Require administrator approval above the automatic funding limit.'),
 ('customer_bank_outbound_enabled', 'false'::jsonb, 'Customer outbound bank transfers are intentionally disabled in this phase.')
on conflict (control_key) do nothing;

-- Store provider price/commission evidence, not fabricated customer discounts.
create table if not exists public.provider_pricing_snapshots (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  service_id text not null,
  service_type text not null check (service_type in ('airtime','data','electricity','cable_tv','other')),
  variation_code text,
  face_value_minor bigint,
  provider_cost_minor bigint,
  commission_minor bigint,
  commission_rate numeric(12,6),
  commission_rate_type text,
  computation_type text,
  evidence_source text not null check (evidence_source in ('catalogue','purchase_response','requery_response','manual_verified')),
  provider_reference text,
  captured_at timestamptz not null default now(),
  expires_at timestamptz,
  raw_evidence jsonb not null default '{}'::jsonb
);
create index if not exists idx_provider_pricing_service_captured on public.provider_pricing_snapshots(provider, service_id, captured_at desc);

-- End-user read access is deliberately narrow. All writes and provider webhooks
-- must use trusted Edge Functions/service role after signature verification.
alter table public.collection_accounts enable row level security;
alter table public.collection_payments enable row level security;
alter table public.financial_accounts enable row level security;
alter table public.financial_journals enable row level security;
alter table public.financial_journal_entries enable row level security;
alter table public.provider_funding_requests enable row level security;
alter table public.finance_controls enable row level security;
alter table public.provider_pricing_snapshots enable row level security;

drop policy if exists "users read own collection accounts" on public.collection_accounts;
create policy "users read own collection accounts" on public.collection_accounts
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists "users read own collection payments" on public.collection_payments;
create policy "users read own collection payments" on public.collection_payments
  for select to authenticated using (auth.uid() = user_id);

-- No client policies for ledger, provider-funding controls, pricing evidence,
-- or financial settings: service-role only. Never expose these tables to anon.
revoke all on public.financial_accounts, public.financial_journals, public.financial_journal_entries,
  public.provider_funding_requests, public.finance_controls, public.provider_pricing_snapshots
  from anon, authenticated;
revoke insert, update, delete on public.collection_accounts, public.collection_payments from anon, authenticated;
grant select on public.collection_accounts, public.collection_payments to authenticated;

-- Guard journal immutability at the database layer. Corrections must be new journals.
create or replace function public.prevent_financial_journal_mutation()
returns trigger language plpgsql set search_path = public as $$
begin
  raise exception 'financial_journals_are_immutable';
end;
$$;
drop trigger if exists trg_financial_journals_immutable on public.financial_journals;
create trigger trg_financial_journals_immutable before update or delete on public.financial_journals
  for each row execute function public.prevent_financial_journal_mutation();
drop trigger if exists trg_financial_entries_immutable on public.financial_journal_entries;
create trigger trg_financial_entries_immutable before update or delete on public.financial_journal_entries
  for each row execute function public.prevent_financial_journal_mutation();

-- This migration creates the ledger structure only. It intentionally does not
-- move existing wallet/pool balances or activate Monnify/OPay bank APIs.

-- Single trusted posting path. A journal cannot be posted unless debits equal
-- credits independently for every currency represented in its entries.
create or replace function public.post_financial_journal(
  p_journal_reference text,
  p_event_type text,
  p_source_provider text,
  p_source_reference text,
  p_description text,
  p_metadata jsonb,
  p_entries jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_journal_id uuid;
  v_entry jsonb;
  v_account_id uuid;
  v_direction text;
  v_amount bigint;
  v_currency char(3);
  v_count integer := 0;
  v_bad boolean;
begin
  if coalesce(trim(p_journal_reference), '') = '' then raise exception 'journal_reference_required'; end if;
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) < 2 then
    raise exception 'at_least_two_entries_required';
  end if;

  -- Validate each entry and ensure all referenced accounts exist and are active.
  for v_entry in select value from jsonb_array_elements(p_entries) loop
    v_count := v_count + 1;
    v_account_id := (v_entry->>'account_id')::uuid;
    v_direction := v_entry->>'direction';
    v_amount := (v_entry->>'amount_minor')::bigint;
    v_currency := coalesce(v_entry->>'currency', 'NGN')::char(3);
    if v_account_id is null or v_direction not in ('debit','credit') or v_amount is null or v_amount <= 0 then raise exception 'invalid_journal_entry'; end if;
    if not exists (select 1 from public.financial_accounts where id = v_account_id and is_active and currency = v_currency) then
      raise exception 'financial_account_missing_inactive_or_currency_mismatch';
    end if;
  end loop;

  select exists (
    select normalized.currency
      from (select e.direction, e.amount_minor, coalesce(e.currency,'NGN')::char(3) as currency
              from jsonb_to_recordset(p_entries) as e(account_id uuid, direction text, amount_minor bigint, currency char(3))) normalized
     group by normalized.currency
    having sum(case when normalized.direction = 'debit' then normalized.amount_minor else 0 end)
        <> sum(case when normalized.direction = 'credit' then normalized.amount_minor else 0 end)
  ) into v_bad;
  if v_bad then raise exception 'journal_not_balanced'; end if;

  insert into public.financial_journals(journal_reference,event_type,source_provider,source_reference,description,metadata)
  values (p_journal_reference,p_event_type,coalesce(p_source_provider,'internal'),p_source_reference,p_description,coalesce(p_metadata,'{}'::jsonb))
  returning id into v_journal_id;

  insert into public.financial_journal_entries(journal_id,account_id,direction,amount_minor,currency)
  select v_journal_id, e.account_id, e.direction, e.amount_minor, coalesce(e.currency,'NGN')::char(3)
    from jsonb_to_recordset(p_entries) as e(account_id uuid, direction text, amount_minor bigint, currency char(3));

  return v_journal_id;
end;
$$;
revoke all on function public.post_financial_journal(text,text,text,text,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.post_financial_journal(text,text,text,text,text,jsonb,jsonb) to service_role;
