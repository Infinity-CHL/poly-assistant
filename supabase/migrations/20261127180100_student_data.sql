create type public.task_status as enum ('pending', 'completed');
create type public.chat_message_role as enum ('user', 'assistant');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(btrim(display_name)) between 1 and 120),
  group_id uuid references public.academic_groups(id),
  subgroup_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (subgroup_id, group_id) references public.academic_subgroups (id, group_id),
  check (subgroup_id is null or group_id is not null)
);

create index profiles_group_id_idx on public.profiles (group_id) where group_id is not null;
create index profiles_subgroup_id_idx on public.profiles (subgroup_id) where subgroup_id is not null;

create function app_private.create_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function app_private.create_profile() from public, anon, authenticated;

create trigger auth_users_create_profile
after insert on auth.users
for each row execute function app_private.create_profile();

insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 240),
  description text check (char_length(description) <= 4000),
  due_at timestamptz,
  status public.task_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tasks_owner_due_at_idx on public.tasks (owner_id, due_at);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 240),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_owner_created_at_idx
on public.notifications (owner_id, created_at desc);

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index chats_owner_updated_at_idx on public.chats (owner_id, updated_at desc);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats(id) on delete cascade,
  role public.chat_message_role not null default 'user',
  content text not null check (char_length(btrim(content)) between 1 and 16000),
  created_at timestamptz not null default now()
);

create index chat_messages_chat_created_at_idx on public.chat_messages (chat_id, created_at, id);

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function app_private.set_updated_at();

create trigger tasks_set_updated_at
before update on public.tasks
for each row execute function app_private.set_updated_at();

create trigger chats_set_updated_at
before update on public.chats
for each row execute function app_private.set_updated_at();

alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.notifications enable row level security;
alter table public.chats enable row level security;
alter table public.chat_messages enable row level security;

revoke all on public.profiles, public.tasks, public.notifications, public.chats, public.chat_messages
from public, anon, authenticated, service_role;

grant select, insert, update, delete on
  public.profiles, public.tasks, public.notifications, public.chats, public.chat_messages
to service_role;

grant select on public.profiles, public.tasks, public.notifications, public.chats, public.chat_messages
to authenticated;

grant update (display_name, group_id, subgroup_id) on public.profiles to authenticated;
grant insert (title, description, due_at, status) on public.tasks to authenticated;
grant update (title, description, due_at, status) on public.tasks to authenticated;
grant delete on public.tasks to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant insert (title) on public.chats to authenticated;
grant update (title) on public.chats to authenticated;
grant delete on public.chats to authenticated;
grant insert (chat_id, content) on public.chat_messages to authenticated;

create policy profiles_select_own on public.profiles for select to authenticated
using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy tasks_select_own on public.tasks for select to authenticated
using (owner_id = (select auth.uid()));
create policy tasks_insert_own on public.tasks for insert to authenticated
with check (owner_id = (select auth.uid()));
create policy tasks_update_own on public.tasks for update to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy tasks_delete_own on public.tasks for delete to authenticated
using (owner_id = (select auth.uid()));

create policy notifications_select_own on public.notifications for select to authenticated
using (owner_id = (select auth.uid()));
create policy notifications_update_own on public.notifications for update to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy chats_select_own on public.chats for select to authenticated
using (owner_id = (select auth.uid()));
create policy chats_insert_own on public.chats for insert to authenticated
with check (owner_id = (select auth.uid()));
create policy chats_update_own on public.chats for update to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy chats_delete_own on public.chats for delete to authenticated
using (owner_id = (select auth.uid()));

create policy messages_select_own on public.chat_messages for select to authenticated
using (
  exists (
    select 1 from public.chats as chat
    where chat.id = chat_id and chat.owner_id = (select auth.uid())
  )
);

create policy messages_insert_as_user on public.chat_messages for insert to authenticated
with check (
  role = 'user'
  and exists (
    select 1 from public.chats as chat
    where chat.id = chat_id and chat.owner_id = (select auth.uid())
  )
);
