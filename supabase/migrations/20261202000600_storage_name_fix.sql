-- =====================================================================
-- v0.37.1 — إصلاح ثلاث قواعد ملفات ظهرت في جولة التجربة
--
-- داخل الاستعلام الفرعي كانت كلمة name تعود لعمود الجدول الداخلي (اسم البند، اسم
-- المقترح، اسم المستند) لا لمسار الملف، فكانت القاعدة ترفض دائماً:
-- 1. رفع صورة الفاتورة (budget_lines.name)
-- 2. إرفاق ملف بالمقترح (proposals.name)
-- 3. فتح ملف من «المستندات» (project_documents.name)
-- =====================================================================

drop policy if exists project_files_insert on storage.objects;
create policy project_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and (
        ((storage.foldername(objects.name))[1] = 'projects'
          and private.can_edit_project(private.try_uuid((storage.foldername(objects.name))[2])))
     or ((storage.foldername(objects.name))[1] = 'proposals'
          and exists (select 1 from public.proposals p
                       where p.id = private.try_uuid((storage.foldername(objects.name))[2])
                         and p.author_id = private.effective_uid()
                         and p.status in ('draft', 'returned')))));

drop policy if exists invoice_files_insert on storage.objects;
create policy invoice_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files'
    and (storage.foldername(objects.name))[1] = 'projects' and (storage.foldername(objects.name))[3] = 'invoices'
    and exists (select 1 from public.budget_lines l
                 where l.project_id = private.try_uuid((storage.foldername(objects.name))[2]) and private.can_spend_line(l.id)));

drop policy if exists project_docs_read on storage.objects;
create policy project_docs_read on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(objects.name))[1] = 'docs'
    and exists (select 1 from public.project_documents d
                 where d.file_path = objects.name and d.removed_at is null and private.can_view_document(d.project_id, d.visibility)));
