alter table public.notifications add column dismissed_at timestamptz;

-- Keep the original row and its deduplication key. The existing owner policies
-- restrict both reads and updates to the account that owns the row.
grant update (dismissed_at) on public.notifications to authenticated;
