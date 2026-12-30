-- Shared editorial picks live in studio.body under the existing row lock.
-- Keep private credentials and OAuth state outside the studio snapshot.
create table if not exists promptcast.youtube_connection (
 host text primary key references promptcast.hosts check (host='Val'),
 generation uuid not null,
 session_hash text,
 state_hash text,
 expires timestamptz,
 channel_id text,
 encrypted_refresh text
);
alter table promptcast.youtube_connection enable row level security;
revoke all on promptcast.youtube_connection from public;
