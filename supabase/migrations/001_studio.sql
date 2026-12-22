create schema if not exists promptcast;
revoke all on schema promptcast from public;
create table if not exists promptcast.hosts (
  host text primary key check (host in ('Peter','Val')),
  salt text not null, password_hash text not null
);
create table if not exists promptcast.sessions (
  token_hash text primary key, host text not null references promptcast.hosts,
  seen timestamptz default now(), expires timestamptz default now()+interval '30 days'
);
create table if not exists promptcast.notes (
  host text references promptcast.hosts, segment text, body text not null,
  primary key(host,segment)
);
create table if not exists promptcast.studio (
  id boolean primary key default true check (id), revision integer not null default 0,
  body jsonb not null
);
alter table promptcast.hosts enable row level security;
alter table promptcast.sessions enable row level security;
alter table promptcast.studio enable row level security;
alter table promptcast.notes enable row level security;
revoke all on all tables in schema promptcast from public;
