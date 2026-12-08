-- Private storage bucket for client files.
-- Files are stored as <org_id>/<project_id>/<file name>, so the first folder decides who can see them.

insert into storage.buckets (id, name, public)
values ('client-files', 'client-files', false)
on conflict (id) do nothing;

create policy "client-files: read own org or staff" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'client-files'
    and ((storage.foldername(name))[1] = public.my_org()::text or public.is_staff())
  );

create policy "client-files: upload to own org" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'client-files'
    and ((storage.foldername(name))[1] = public.my_org()::text or public.is_staff())
  );

create policy "client-files: staff delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'client-files' and public.is_staff());
