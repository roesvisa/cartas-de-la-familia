create table private.progress_reset_backups (
  reset_key text primary key,
  collection_id text not null,
  created_at timestamptz not null default now(),
  snapshot jsonb not null
);
alter table private.progress_reset_backups enable row level security;
revoke all on private.progress_reset_backups from public, anon, authenticated;
