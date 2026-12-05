create table app_private.push_devices (
  endpoint text primary key check (
    char_length(endpoint) between 32 and 2048 and
    endpoint ~ '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com)/[^[:space:]\\]+$'
  ),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_secret text not null check (auth_secret ~ '^[A-Za-z0-9_-]{22}$'),
  topics text[] not null check (
    cardinality(topics) between 1 and 4 and
    topics <@ array['tasks', 'schedule', 'announcements', 'updates']::text[]
  )
);
alter table app_private.push_devices enable row level security;
revoke all on app_private.push_devices from public, anon, authenticated, service_role;
create index push_devices_owner_id_idx on app_private.push_devices(owner_id);

create function public.save_push_device(
  p_owner uuid, p_endpoint text, p_p256dh text, p_auth_secret text, p_topics text[]
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or p_owner is distinct from auth.uid() then
    raise exception 'push_device_access_required' using errcode = '42501';
  end if;
  insert into app_private.push_devices(endpoint, owner_id, p256dh, auth_secret, topics)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth_secret, p_topics)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth_secret = excluded.auth_secret, topics = excluded.topics
    where push_devices.owner_id = auth.uid();
  if not found then
    raise exception 'push_device_access_required' using errcode = '42501';
  end if;
end;
$$;

create function public.get_push_topics(p_endpoint text)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select topics from app_private.push_devices where endpoint = p_endpoint and owner_id = auth.uid();
$$;

create function public.remove_push_device(p_owner uuid, p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or p_owner is distinct from auth.uid() then
    raise exception 'push_device_access_required' using errcode = '42501';
  end if;
  delete from app_private.push_devices where endpoint = p_endpoint and owner_id = auth.uid();
end;
$$;

revoke all on function public.save_push_device(uuid, text, text, text, text[]),
  public.get_push_topics(text), public.remove_push_device(uuid, text)
from public, anon, authenticated, service_role;
grant execute on function public.save_push_device(uuid, text, text, text, text[]),
  public.get_push_topics(text), public.remove_push_device(uuid, text)
to authenticated;
