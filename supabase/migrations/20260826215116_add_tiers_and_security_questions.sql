-- Tier column on profiles
alter table public.profiles
  add column if not exists tier text not null default 'tier_1'
  check (tier in ('tier_1', 'tier_2'));

comment on column public.profiles.tier is
  'tier_1: capped at 500,000 NGN per transaction and 500,000 NGN per day. tier_2: no cap. Self-serve upgrade, no admin approval required.';

-- Security questions catalog (fixed set of 3)
create table if not exists public.security_questions (
  id smallint primary key,
  question text not null,
  active boolean not null default true
);

insert into public.security_questions (id, question) values
  (1, 'What is your mother''s maiden name?'),
  (2, 'What primary school did you attend?'),
  (3, 'What was your childhood nickname?')
on conflict (id) do nothing;

-- Per-user chosen question + hashed answer (Sunpay Secure)
create table if not exists public.user_security_answers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  question_id smallint not null references public.security_questions(id),
  answer_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_security_answers enable row level security;

create policy "users read own security answer state"
  on public.user_security_answers for select
  using (auth.uid() = user_id);

-- Note: no policy allowing users to read answer_hash contents into client logic beyond
-- existence checks is enforced at the application layer; edge functions use the service role.
;
