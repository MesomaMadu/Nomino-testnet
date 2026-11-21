-- Ledger schema (spec 8.2). Token amounts are numeric(78,0): they fit a uint256.
-- Addresses are stored lowercase hex. Safe to run repeatedly.

create table if not exists users (
  id uuid primary key,
  address text unique,                      -- set once the wallet exists (Privy sign-in)
  handle text unique,
  rate_per_second numeric(78,0),
  available boolean not null default false,
  created_at timestamptz not null default now(),
  constraint users_address_lower check (address = lower(address))
);

-- Privy sign-in: a user is identified by their Privy id; the wallet address is attached when the
-- wallet step is done. Older rows (wallet sign-in) keep working. Safe to run repeatedly.
alter table users add column if not exists privy_did text;
create unique index if not exists users_privy_did_key on users (privy_did) where privy_did is not null;
alter table users alter column address drop not null;

create table if not exists calls (
  id uuid primary key,
  session_id bytea unique,                  -- null until lock verified
  payer_id uuid not null references users(id),
  payee_id uuid not null references users(id),
  rate_per_second numeric(78,0) not null,   -- snapshot at creation
  budget numeric(78,0) not null,
  chain_expiry bigint not null,
  state text not null,
  end_reason text,
  created_at timestamptz not null default now(),
  connected_at timestamptz,
  ended_at timestamptz,
  blocks_paid integer not null default 0,
  highest_cumulative numeric(78,0) not null default 0,
  highest_voucher_sig bytea,
  lock_tx text, claim_tx text, finalize_tx text,
  -- Terms the lock must match (spec step 4). Salt is bound to the payer inside the session id.
  salt bytea not null,
  constraint calls_budget_positive check (budget > 0),
  constraint calls_highest_within_budget check (highest_cumulative <= budget)
);

create table if not exists call_events (      -- append-only state log
  id bigserial primary key,
  call_id uuid not null references calls(id),
  at timestamptz not null default now(),
  type text not null,
  data jsonb
);

create table if not exists chain_cursor (
  name text primary key,
  last_block bigint not null
);

create index if not exists calls_payer_created on calls(payer_id, created_at desc);
create index if not exists calls_payee_created on calls(payee_id, created_at desc);
create index if not exists calls_open_state on calls(state) where state <> 'SETTLED';
create index if not exists call_events_call on call_events(call_id, id);
