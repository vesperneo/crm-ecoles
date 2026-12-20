insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'school-assets',
  'school-assets',
  true,
  1048576,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

create policy school_assets_direction_insert on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'school-assets'
    and public.has_role(
      ((storage.foldername(name))[1])::uuid,
      array['direction']::public.member_role[]
    )
  );

create policy school_assets_direction_update on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'school-assets'
    and public.has_role(
      ((storage.foldername(name))[1])::uuid,
      array['direction']::public.member_role[]
    )
  )
  with check (
    bucket_id = 'school-assets'
    and public.has_role(
      ((storage.foldername(name))[1])::uuid,
      array['direction']::public.member_role[]
    )
  );

create policy school_assets_direction_delete on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'school-assets'
    and public.has_role(
      ((storage.foldername(name))[1])::uuid,
      array['direction']::public.member_role[]
    )
  );