-- Deferred. Auth owns its indexes. Keep the one-Google-per-owner constraint
-- private and bind it to the immutable UUID of the actual identity.
begin;
do $$
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Google identity backfill requires READ COMMITTED';
  end if;
  if pg_catalog.row_security_active('auth.identities'::regclass) then
    raise exception 'Google identity backfill requires unfiltered visibility';
  end if;
end;
$$;

create table app_private.google_identity_owners (
  user_id uuid primary key,
  identity_id uuid not null unique
);
alter table app_private.google_identity_owners enable row level security;
revoke all on app_private.google_identity_owners
  from public, anon, authenticated, service_role, supabase_auth_admin;

-- Only an actual users INSERT can issue a proof. The top-level xid survives
-- savepoints. Unused proofs expire at commit, including non-OAuth signups.
create table app_private.google_signup_proofs (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  transaction_id xid8 not null,
  signup_email text collate pg_catalog."C" not null
);
alter table app_private.google_signup_proofs enable row level security;
revoke all on app_private.google_signup_proofs
  from public, anon, authenticated, service_role, supabase_auth_admin;

create function app_private.issue_google_signup_proof()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_relid <> 'auth.users'::regclass or tg_op <> 'INSERT' then
    raise exception 'identity_policy' using errcode = '23514';
  end if;
  if new.is_anonymous is false and new.email_confirmed_at is null
    and nullif(new.encrypted_password, '') is null
    and lower(new.email collate pg_catalog."C") ~ '^[a-z0-9.]+@gmail[.]com$' then
    insert into app_private.google_signup_proofs values
      (new.id, pg_catalog.pg_current_xact_id(), lower(new.email collate pg_catalog."C"));
  end if;
  return null;
end;
$$;
revoke all on function app_private.issue_google_signup_proof()
  from public, anon, authenticated, service_role, supabase_auth_admin;

create function app_private.expire_google_signup_proof()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_relid <> 'app_private.google_signup_proofs'::regclass or tg_op <> 'INSERT' then
    raise exception 'identity_policy' using errcode = '23514';
  end if;
  delete from app_private.google_signup_proofs
    where owner_id = new.owner_id and transaction_id = new.transaction_id;
  return null;
end;
$$;
revoke all on function app_private.expire_google_signup_proof()
  from public, anon, authenticated, service_role, supabase_auth_admin;

create constraint trigger poly_expire_google_signup_proof
after insert on app_private.google_signup_proofs
deferrable initially deferred for each row
execute function app_private.expire_google_signup_proof();

create trigger poly_issue_google_signup_proof
after insert on auth.users for each row
execute function app_private.issue_google_signup_proof();

-- A change of signup credentials ends the exception, even if later reversed.
-- Rolling back the change to a savepoint restores both user and proof.
create function app_private.revoke_google_signup_proof()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_relid <> 'auth.users'::regclass or tg_op <> 'UPDATE' then
    raise exception 'identity_policy' using errcode = '23514';
  end if;
  delete from app_private.google_signup_proofs
    where owner_id = old.id and transaction_id = pg_catalog.pg_current_xact_id();
  return null;
end;
$$;
revoke all on function app_private.revoke_google_signup_proof()
  from public, anon, authenticated, service_role, supabase_auth_admin;

create trigger poly_revoke_google_signup_proof
after update on auth.users for each row
when (old.email_confirmed_at is null and (
  lower(old.email collate pg_catalog."C") is distinct from lower(new.email collate pg_catalog."C")
  or new.email_confirmed_at is not null
  or old.is_anonymous is distinct from new.is_anonymous
  or nullif(old.encrypted_password, '') is distinct from nullif(new.encrypted_password, '')
))
execute function app_private.revoke_google_signup_proof();

-- Opt in to this wrapper separately. Keep the existing function for existing callers.
create function public.hook_validate_new_account_with_guests(event jsonb)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
begin
  if event #> '{user,is_anonymous}' = 'true'::jsonb
    and coalesce(event #>> '{user,email}', '') = ''
    and coalesce(event #>> '{user,phone}', '') = '' then
    return '{}'::jsonb;
  end if;
  return public.hook_validate_new_account(event);
end;
$$;
revoke all on function public.hook_validate_new_account_with_guests(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.hook_validate_new_account_with_guests(jsonb)
  to supabase_auth_admin;

-- Only Auth may write identities. Never consume raw_user_meta_data here.
-- Both OAuth and id_token flows write the provider evidence in this transaction.
create function app_private.guard_google_identity()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  address text := lower(new.identity_data->>'email' collate pg_catalog."C");
  confirmed boolean;
begin
  if tg_relid <> 'auth.identities'::regclass or tg_op not in ('INSERT','UPDATE') then
    raise exception 'identity_policy' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (old.provider = 'google' or new.provider = 'google') and
    (old.id, old.user_id, old.provider, old.provider_id)
      is distinct from (new.id, new.user_id, new.provider, new.provider_id) then
    raise exception 'identity_policy' using errcode = '23514';
  end if;
  if new.provider <> 'google' then return new; end if;

  if new.identity_data->'email_verified' is distinct from 'true'::jsonb
    or jsonb_typeof(new.identity_data->'sub') is distinct from 'string'
    or nullif(btrim(new.provider_id), '') is null
    or new.identity_data->>'sub' is distinct from new.provider_id
    or address is null or address !~ '^[a-z0-9.]+@gmail[.]com$'
    or public.hook_validate_new_account(
      jsonb_build_object('user', jsonb_build_object('email', address))
    ) is distinct from '{}'::jsonb then
    raise exception 'identity_policy' using errcode = '23514';
  end if;

  -- New OAuth accounts receive their first identity before GoTrue confirms
  -- the email. Existing password accounts must have confirmed it beforehand.
  select u.email_confirmed_at is not null into confirmed from auth.users u
  where u.id = new.user_id and u.is_anonymous is false
    and lower(u.email collate pg_catalog."C") = address
    and (u.email_confirmed_at is not null or (
      tg_op = 'INSERT'
      and nullif(u.encrypted_password, '') is null
      and not exists (select 1 from auth.identities i where i.user_id = u.id)
    ))
  for update of u;
  if not found or exists (
    select 1 from auth.identities i where i.user_id = new.user_id
      and i.provider = 'google' and i.provider_id <> new.provider_id
  ) then
    raise exception 'identity_policy' using errcode = '23514';
  end if;
  if not confirmed then
    delete from app_private.google_signup_proofs p
    where p.owner_id = new.user_id and p.transaction_id = pg_catalog.pg_current_xact_id()
      and p.signup_email = address;
    if not found then
      raise exception 'identity_policy' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_google_identity()
  from public, anon, authenticated, service_role, supabase_auth_admin;

create trigger poly_guard_google_identity
before insert or update of id, identity_data, provider, provider_id, user_id on auth.identities
for each row execute function app_private.guard_google_identity();

-- AFTER runs only for writes actually performed, including FK cascades
-- from auth.users. Never release a reservation by user_id alone.
create function app_private.sync_google_identity_owner()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_relid <> 'auth.identities'::regclass or tg_op not in ('INSERT','UPDATE','DELETE') then
    raise exception 'identity_policy' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then
    if old.provider <> 'google' then return null; end if;
    delete from app_private.google_identity_owners
      where user_id = old.user_id and identity_id = old.id;
  elsif tg_op = 'INSERT' then
    if new.provider <> 'google' then return null; end if;
    insert into app_private.google_identity_owners (user_id, identity_id)
      values (new.user_id, new.id);
  else
    if old.provider <> 'google' and new.provider <> 'google' then return null; end if;
    if (old.id, old.user_id, old.provider, old.provider_id)
         is distinct from (new.id, new.user_id, new.provider, new.provider_id) then
      raise exception 'identity_policy' using errcode = '23514';
    end if;
    perform 1 from app_private.google_identity_owners
      where user_id = new.user_id and identity_id = new.id;
  end if;
  if not found then
    raise exception 'identity_policy' using errcode = '23514';
  end if;
  return null;
end;
$$;
revoke all on function app_private.sync_google_identity_owner()
  from public, anon, authenticated, service_role, supabase_auth_admin;

create trigger poly_sync_google_identity_owner
after insert or update or delete on auth.identities
for each row execute function app_private.sync_google_identity_owner();

-- CREATE TRIGGER holds SHARE ROW EXCLUSIVE through COMMIT. The fresh
-- statement snapshot includes writers that finished while DDL waited.
-- No conflict handler: any duplicate rolls back the entire migration.
insert into app_private.google_identity_owners (user_id, identity_id)
select user_id, id from auth.identities where provider = 'google';
commit;
