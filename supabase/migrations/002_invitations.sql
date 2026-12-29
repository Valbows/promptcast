create table if not exists promptcast.invitations (
  host text primary key check (host in ('Peter','Val')),
  code_hash text not null,
  expires timestamptz not null
);
alter table promptcast.invitations enable row level security;
revoke all on promptcast.invitations from public;
