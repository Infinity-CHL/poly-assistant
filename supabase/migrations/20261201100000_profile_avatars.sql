begin;

alter table public.profiles
  add column avatar_path text,
  add constraint profiles_avatar_path_owned check (
    avatar_path is null or avatar_path ~ (
      '^' || id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]jpg$'
    )
  );

grant update (avatar_path) on public.profiles to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-avatars', 'profile-avatars', false, 524288, array['image/jpeg']);

create policy profile_avatars_read_own on storage.objects
for select to authenticated using (
  bucket_id = 'profile-avatars' and owner_id = (select auth.uid())::text
  and name like (select auth.uid())::text || '/%'
);

create policy profile_avatars_upload_own on storage.objects
for insert to authenticated with check (
  bucket_id = 'profile-avatars' and owner_id = (select auth.uid())::text
  and name ~ ('^' || (select auth.uid())::text ||
    '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]jpg$')
);

create policy profile_avatars_delete_unused_own on storage.objects
for delete to authenticated using (
  bucket_id = 'profile-avatars' and owner_id = (select auth.uid())::text
  and name like (select auth.uid())::text || '/%'
  and not exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and avatar_path = storage.objects.name
  )
);

commit;
