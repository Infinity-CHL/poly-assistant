create table app_private.product_feedback (
  id uuid primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('rating', 'bug', 'idea', 'schedule', 'assistant')),
  rating smallint check (rating between 1 and 5),
  comment text check (char_length(comment) between 1 and 1000),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  check (rating is not null or comment is not null)
);
create index product_feedback_owner_recent on app_private.product_feedback(owner_id, created_at desc);
create index product_feedback_recent on app_private.product_feedback(created_at desc, id);
alter table app_private.product_feedback enable row level security;
revoke all on app_private.product_feedback from public, anon, authenticated, service_role;

create function public.submit_product_feedback(
  p_request uuid, p_category text, p_rating integer, p_comment text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  saved app_private.product_feedback;
  body text := nullif(btrim(p_comment, E' \t\r\n'), '');
begin
  if actor is null or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'is_anonymous', 'false') = 'true' then
    raise exception 'account_required' using errcode = '42501';
  end if;
  if p_request is null or p_category is null or p_category not in ('rating', 'bug', 'idea', 'schedule', 'assistant')
    or (p_rating is not null and p_rating not between 1 and 5)
    or (p_category = 'rating' and p_rating is null)
    or (p_rating is null and body is null)
    or char_length(body) > 1000 or translate(body, E'\n\t', '') ~ '[[:cntrl:]]' then
    raise exception 'invalid_feedback' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 988));
  select * into saved from app_private.product_feedback where id = p_request;
  if found then
    if (saved.owner_id, saved.category, saved.rating, saved.comment)
       is distinct from (actor, p_category, p_rating, body) then
      raise exception 'invalid_feedback' using errcode = '22023';
    end if;
    return;
  end if;

  if (select count(*) from app_private.product_feedback
      where owner_id = actor and created_at >= (date_trunc('day', now(), 'Europe/Moscow'))) >= 3 then
    raise exception 'feedback_daily_limit';
  end if;
  delete from app_private.product_feedback where created_at < now() - interval '90 days';
  insert into app_private.product_feedback(id, owner_id, category, rating, comment)
    values (p_request, actor, p_category, p_rating, body);
end;
$$;

create function public.get_admin_feedback()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare recent timestamptz := now() - interval '90 days';
begin
  if not exists (select 1 from app_private.staff_roles where profile_id = auth.uid() and role = 'admin') then
    raise exception 'admin_access_required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'received', (select count(*) from app_private.product_feedback where created_at >= recent),
    'rated', (select count(rating) from app_private.product_feedback where created_at >= recent),
    'average', (select round(avg(rating), 2) from app_private.product_feedback where created_at >= recent),
    'items', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.created_at desc, row_data.id)
      from (
        select id, category, rating, comment, created_at, reviewed_at
        from app_private.product_feedback where created_at >= recent order by created_at desc, id limit 50
      ) row_data
    ), '[]'::jsonb)
  );
end;
$$;

create function public.review_product_feedback(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from app_private.staff_roles where profile_id = auth.uid() and role = 'admin' for share;
  if not found then raise exception 'admin_access_required' using errcode = '42501'; end if;
  update app_private.product_feedback set reviewed_at = now(), reviewed_by = auth.uid()
  where id = p_id and reviewed_at is null and created_at >= now() - interval '90 days';
end;
$$;

revoke all on function public.submit_product_feedback(uuid, text, integer, text),
  public.get_admin_feedback(), public.review_product_feedback(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.submit_product_feedback(uuid, text, integer, text),
  public.get_admin_feedback(), public.review_product_feedback(uuid)
to authenticated;
