create function public.get_admin_operations()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from app_private.staff_roles where profile_id = auth.uid() and role = 'admin') then
    raise exception 'admin_access_required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'sync', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.finished_at desc, row_data.id)
      from (
        select l.id, g.code as group_code, l.scope_key as mode, l.finished_at, l.outcome,
          case when l.error_code ~ '^[a-z0-9_]{1,60}$' then l.error_code
               when l.error_code is not null then 'source_error' end as error_code
        from public.sync_logs l
        join public.academic_groups g on g.id = l.group_id
        join public.data_sources source on source.id = l.data_source_id
        where not source.is_demo and l.scope_key in ('regular', 'session')
        order by l.finished_at desc, l.id limit 20
      ) row_data
    ), '[]'::jsonb),
    'knowledge', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.title, row_data.id)
      from (
        select slug as id, title, knowledge_verified_on as verified_on
        from public.documents
        where knowledge_review_status = 'draft' and published_at is null and not knowledge_is_demo
        order by title, slug limit 30
      ) row_data
    ), '[]'::jsonb),
    'usage', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.provider, row_data.model)
      from (
        select provider, model, count(*) as attempts, sum(actual_tokens) as recorded_tokens
        from app_private.assistant_model_usage
        where day between (now() at time zone 'Europe/Moscow')::date - 29 and (now() at time zone 'Europe/Moscow')::date
        group by provider, model order by provider, model limit 20
      ) row_data
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_admin_operations() from public, anon, authenticated, service_role;
grant execute on function public.get_admin_operations() to authenticated;
