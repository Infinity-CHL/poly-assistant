-- Deferred. Requires TRIGGER on auth.identities and the GoTrue identity contract.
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
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  address text := lower(new.identity_data->>'email' collate pg_catalog."C");
begin
  if tg_op = 'UPDATE' and (old.provider = 'google' or new.provider = 'google') and
    (old.user_id, old.provider, old.provider_id)
      is distinct from (new.user_id, new.provider, new.provider_id) then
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
  perform 1 from auth.users u
  where u.id = new.user_id and u.is_anonymous is false
    and lower(u.email collate pg_catalog."C") = address
    and (u.email_confirmed_at is not null or (
      tg_op = 'INSERT' and u.xmin = pg_catalog.pg_current_xact_id()::xid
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
  -- The owner lock serializes concurrent attempts to add another Google sub.
  if tg_op = 'INSERT' and exists (
    select 1 from auth.identities i
    where i.user_id = new.user_id and i.provider = 'google'
      and i.provider_id <> new.provider_id
  ) then
    raise exception 'identity_policy' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_google_identity()
  from public, anon, authenticated, service_role;

create trigger poly_guard_google_identity
before insert or update of identity_data, provider, provider_id, user_id on auth.identities
for each row execute function app_private.guard_google_identity();
