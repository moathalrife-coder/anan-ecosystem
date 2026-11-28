-- =====================================================================
-- ملفات المشاريع والمقترحات (Supabase Storage، حاوية خاصة)
-- المسار: projects/<project_id>/...  أو  proposals/<proposal_id>/...
-- القراءة لمن يرى المشروع أو المقترح، والرفع لمن يعدّله.
-- =====================================================================

create function private.try_uuid(t text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return t::uuid;
exception when others then
  return null;
end $$;
grant execute on function private.try_uuid(text) to authenticated;

insert into storage.buckets (id, name, public)
values ('project-files', 'project-files', false)
on conflict (id) do nothing;

create policy project_files_read on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and (
        ((storage.foldername(name))[1] = 'projects'
          and private.can_view_project(private.try_uuid((storage.foldername(name))[2])))
     or ((storage.foldername(name))[1] = 'proposals'
          and private.can_view_proposal(private.try_uuid((storage.foldername(name))[2])))));

create policy project_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and (
        ((storage.foldername(name))[1] = 'projects'
          and private.can_edit_project(private.try_uuid((storage.foldername(name))[2])))
     or ((storage.foldername(name))[1] = 'proposals'
          and exists (select 1 from public.proposals p
                       where p.id = private.try_uuid((storage.foldername(name))[2])
                         and p.author_id = private.effective_uid()
                         and p.status in ('draft', 'returned')))));
