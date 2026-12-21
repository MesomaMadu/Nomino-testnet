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

-- Permanent reservations keep a deleted public ID from being assigned again.
create table if not exists nomino_ids (id text primary key);
alter table users add column if not exists nomino_id text unique references nomino_ids(id);
alter table users add column if not exists display_name text;
alter table users add column if not exists rate_confirmed boolean not null default false;

create table if not exists web_relations (
  owner uuid references users(id), peer uuid references users(id),
  kind text check(kind in ('contact','block')), primary key(owner,peer,kind),
  check(owner <> peer)
);
create table if not exists web_calls (
  id uuid primary key, caller uuid not null references users(id), callee uuid references users(id),
  target text not null, rate numeric(78,0) not null, state text not null,
  reason text, created_at timestamptz not null default now(), active_at timestamptz, ended_at timestamptz
);
create table if not exists web_contact_labels (
  owner uuid references users(id), target text not null, peer uuid references users(id),
  primary key(owner,target)
);
create index if not exists web_caller_history on web_calls(caller,created_at desc);
create index if not exists web_callee_history on web_calls(callee,created_at desc);
alter table web_calls add column if not exists caller_device uuid;
alter table web_calls add column if not exists default_rate boolean not null default false;
create table if not exists web_reports (
  call_id uuid references web_calls(id), reporter uuid references users(id),
  note text not null, at timestamptz not null default now(), primary key(call_id,reporter)
);
create table if not exists web_push (
  endpoint text primary key, owner uuid not null references users(id), keys jsonb not null
);
alter table web_push add column if not exists last_used_at timestamptz not null default now();
create index if not exists web_push_owner_recent on web_push(owner,last_used_at desc);

alter table users add column if not exists avatar_url text;
alter table users add column if not exists email text;
create table if not exists app_kv (
  k text primary key,
  v text not null,
  expires_at timestamptz
);
create index if not exists app_kv_exp on app_kv (expires_at) where expires_at is not null;
create table if not exists web_signals (
  id bigserial primary key,
  recipient uuid not null,
  device text,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists web_signals_rcpt on web_signals (recipient, id);

-- Ownership, deadlines and readiness survive serverless invocations and worker restarts.
alter table web_calls add column if not exists answer_device uuid;
alter table web_calls add column if not exists deadline_ms bigint;
alter table web_calls add column if not exists caller_ready boolean not null default false;
alter table web_calls add column if not exists callee_ready boolean not null default false;
alter table web_calls add column if not exists caller_seen bigint;
alter table web_calls add column if not exists callee_seen bigint;
alter table web_calls add column if not exists caller_health text;
alter table web_calls add column if not exists callee_health text;
alter table web_calls add column if not exists recovery_until bigint;
alter table web_calls add column if not exists revision int not null default 0;
create index if not exists web_open_calls on web_calls(deadline_ms) where state <> 'ended';
create index if not exists web_signal_age on web_signals(created_at);
alter table users add column if not exists incoming_policy text not null default 'everyone'
  check (incoming_policy in ('everyone','contacts','nobody'));

create table if not exists android_push (
  token text primary key, owner uuid not null references users(id),
  device uuid not null, updated_at timestamptz not null default now(),
  unique(owner,device)
);
create index if not exists android_push_age on android_push(updated_at);

create table if not exists voice_keys (
  owner uuid primary key references users(id), kid text not null, public_key jsonb not null
);
create table if not exists voice_notes (
  call_id uuid primary key references web_calls(id), recipient uuid not null references voice_keys(owner) on delete cascade,
  kid text not null, envelope text not null, expires_at timestamptz not null, delivered_at timestamptz
);
create index if not exists voice_note_expiry on voice_notes(expires_at);

alter table web_calls add column if not exists caller_flow jsonb;
alter table web_calls add column if not exists callee_flow jsonb;

-- Temporary numbers are reserved permanently and only resolvable by their named caller.
create table if not exists web_passes (
  alias text primary key references nomino_ids(id), owner uuid not null references users(id),
  guest uuid not null references users(id), expires_at timestamptz not null,
  revoked boolean not null default false, check(owner<>guest)
);
create index if not exists web_passes_owner on web_passes(owner,expires_at);
alter table web_calls add column if not exists temporary boolean not null default false;

-- Prevent an offline retry from resurrecting a deleted or expired note.
alter table web_calls add column if not exists voice_submitted boolean not null default false;

-- Lab is a simulator. These are micro-USDC test limits, never ledger entries.
create table if not exists web_lab_settings (
  owner uuid primary key references users(id) on delete cascade,
  device uuid not null,
  receive boolean not null default false,
  budget bigint check (budget between 100000 and 50000000)
);
alter table web_calls add column if not exists lab_budget bigint check (lab_budget between 100000 and 50000000);
alter table web_calls add column if not exists lab_rate bigint check (lab_rate between 1 and 1000000);
