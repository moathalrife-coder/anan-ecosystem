-- المرحلة 7 (ج): المواد الإعلامية.
-- الإعلامي يرفع مواد كل لقاء (صور، مونتاج، تصميم، سناب، إعلان) مربوطة بمتطلبات قائد المشروع،
-- ويصل إشعار لمدير المشاريع وقائد المرحلة وقائد المشروع. ولوحة الإعلام تجمع تقدّم كل المشاريع.

-- =====================================================================
-- المواد
-- =====================================================================
create table public.media_items (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete cascade,
  section        public.section not null,
  meeting_id     uuid references public.meetings (id) on delete set null,
  requirement_id uuid references public.committee_plan_items (id) on delete set null,
  kind           text not null check (kind in ('صور', 'مونتاج', 'تصميم', 'تصوير سناب', 'إعلان')),
  file_path      text not null unique,
  file_name      text not null check (length(file_name) <= 200),
  mime           text check (mime is null or length(mime) <= 100),
  size_bytes     bigint check (size_bytes is null or size_bytes >= 0),
  caption        text check (caption is null or length(caption) <= 300),
  featured       boolean not null default false,
  uploaded_by    uuid references public.profiles (id),
  created_at     timestamptz not null default now(),
  removed_at     timestamptz,
  removed_by     uuid references public.profiles (id)
);
create index media_items_project_idx on public.media_items (project_id, created_at desc) where removed_at is null;
create index media_items_meeting_idx on public.media_items (meeting_id) where removed_at is null;
create trigger media_items_section before insert or update on public.media_items
  for each row execute function private.team_member_section();

-- الرفع: أعضاء اللجنة الإعلامية في المشروع، ومن يعدّل المشروع
create function private.can_upload_media(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_project(pid)
      or exists (select 1 from public.team_members tm
                  where tm.project_id = pid and tm.committee = 'media' and tm.user_id = private.effective_uid())
$$;

-- رفع دفعة مواد: إشعار واحد لمدير المشاريع وقائد المرحلة وقائد المشروع
create function public.add_media(p_project uuid, p_meeting uuid, p_kind text, p_requirement uuid,
                                 p_caption text, p_files jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; f jsonb; n int := 0; v_prefix text; v_meet text; v_who text;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_upload_media(p_project) then
    raise exception 'رفع المواد للجنة الإعلامية وقيادة المشروع' using errcode = 'insufficient_privilege';
  end if;
  if pr.status in ('closed', 'archived', 'cancelled') then
    raise exception 'المشروع مغلق' using errcode = 'check_violation';
  end if;
  if p_kind is null or p_kind not in ('صور', 'مونتاج', 'تصميم', 'تصوير سناب', 'إعلان') then
    raise exception 'اختر نوع المادة' using errcode = 'check_violation';
  end if;
  if p_meeting is not null and not exists (select 1 from public.meetings where id = p_meeting and project_id = p_project) then
    raise exception 'اللقاء ليس من هذا المشروع' using errcode = 'check_violation';
  end if;
  if p_requirement is not null and not exists (select 1 from public.committee_plan_items
      where id = p_requirement and project_id = p_project and committee = 'media' and part = 'coverage') then
    raise exception 'المتطلب ليس من متطلبات الإعلام في هذا المشروع' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(coalesce(p_files, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_files) = 0 or jsonb_array_length(p_files) > 50 then
    raise exception 'اختر ملفاً واحداً على الأقل (حتى 50)' using errcode = 'check_violation';
  end if;

  v_prefix := 'projects/' || p_project || '/media/';
  for f in select * from jsonb_array_elements(p_files) loop
    if left(coalesce(f->>'path', ''), length(v_prefix)) <> v_prefix then
      raise exception 'مسار الملف غير صالح' using errcode = 'check_violation';
    end if;
    insert into public.media_items (project_id, meeting_id, requirement_id, kind, file_path, file_name, mime, size_bytes, caption, uploaded_by)
    values (p_project, p_meeting, p_requirement, p_kind, f->>'path', left(coalesce(f->>'name', 'ملف'), 200),
            left(f->>'mime', 100), (f->>'size')::bigint, nullif(left(btrim(coalesce(p_caption, '')), 300), ''), private.effective_uid());
    n := n + 1;
  end loop;

  select 'اللقاء ' || x.n into v_meet from (
    select id, row_number() over (order by meeting_date, start_min) n from public.meetings where project_id = p_project) x
   where x.id = p_meeting;
  select full_name into v_who from public.profiles where id = private.effective_uid();
  perform private.notify_role('project_manager', pr.section, null, 'media.uploaded',
    'مواد إعلامية جديدة: ' || pr.name,
    concat_ws(' · ', n || ' ' || p_kind, v_meet, v_who), '/projects/' || p_project || '/media');
  perform private.notify(x.u, 'media.uploaded', 'مواد إعلامية جديدة: ' || pr.name,
    concat_ws(' · ', n || ' ' || p_kind, v_meet, v_who), '/projects/' || p_project || '/media')
    from (select distinct t.u from unnest(array[pr.stage_leader_id, pr.leader_id]) as t(u)) x
   where x.u is not null and x.u is distinct from private.effective_uid()
     and not exists (select 1 from public.user_roles ur where ur.user_id = x.u and ur.role = 'project_manager'
                      and (ur.section is null or ur.section = pr.section));
  perform private.write_audit('media.add', 'media_items', p_project::text,
    jsonb_build_object('project', pr.name, 'kind', p_kind, 'meeting', p_meeting, 'count', n), null, pr.section);
  return n;
end $$;

-- تعليم مادة «مختارة للنشر»
create function public.set_media_featured(p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.media_items;
begin
  select * into m from public.media_items where id = p_id and removed_at is null;
  if not found or not private.can_upload_media(m.project_id) then
    raise exception 'الاختيار للنشر للجنة الإعلامية وقيادة المشروع' using errcode = 'insufficient_privilege';
  end if;
  update public.media_items set featured = coalesce(p_on, false) where id = p_id;
end $$;

-- حذف مادة: صاحبها أو من يعدّل المشروع. يبقى أثرها في سجل التدقيق
create function public.remove_media(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.media_items;
begin
  select * into m from public.media_items where id = p_id and removed_at is null;
  if not found or not (m.uploaded_by = private.effective_uid() or private.can_edit_project(m.project_id)) then
    raise exception 'الحذف لمن رفع المادة أو قيادة المشروع' using errcode = 'insufficient_privilege';
  end if;
  update public.media_items set removed_at = now(), removed_by = private.effective_uid() where id = p_id;
  perform private.write_audit('media.remove', 'media_items', p_id::text,
    jsonb_build_object('project', m.project_id, 'file', m.file_name, 'kind', m.kind), null, m.section);
end $$;

-- تذكير مسؤول الإعلامية أو قائد المشروع برفع الباقي (من لوحة الإعلام)
create function public.remind_media(p_project uuid, p_to text, p_body text) returns int
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_head uuid; n int := 0; u uuid;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not (private.is_admin_in(pr.section)
      or private.has_role_in('stage_leader', pr.section, pr.stage_level) or pr.leader_id = private.effective_uid()) then
    raise exception 'التذكير لقائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if p_to not in ('head', 'leader', 'both') then
    raise exception 'اختر من يصله التذكير' using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_body, ''))) < 5 then
    raise exception 'اكتب رسالة التذكير' using errcode = 'check_violation';
  end if;
  select tm.user_id into v_head from public.team_members tm
   where tm.project_id = p_project and tm.committee = 'media' and tm.is_head limit 1;
  for u in select distinct x from unnest(array[
             case when p_to in ('head', 'both') then v_head end,
             case when p_to in ('leader', 'both') then pr.leader_id end]) x
           where x is not null and x is distinct from private.effective_uid() loop
    perform private.notify(u, 'media.remind', 'تذكير بالمواد الإعلامية: ' || pr.name, left(btrim(p_body), 500),
                           '/projects/' || p_project || '/media');
    n := n + 1;
  end loop;
  if n = 0 then
    raise exception 'لا يوجد من يصله التذكير (لا مسؤول للإعلامية)' using errcode = 'check_violation';
  end if;
  perform private.write_audit('media.remind', 'projects', p_project::text,
    jsonb_build_object('to', p_to, 'body', left(btrim(p_body), 500)), null, pr.section);
  return n;
end $$;

-- =====================================================================
-- RLS والملفات
-- =====================================================================
alter table public.media_items enable row level security;
create policy media_items_read on public.media_items for select to authenticated
  using (removed_at is null and private.can_view_project(project_id));
revoke all on public.media_items from anon;
grant select on public.media_items to authenticated;

-- الملفات في projects/<المشروع>/media/… : الرفع للإعلامية وقيادة المشروع، والقراءة لمن يرى المشروع (سياسة project_files_read)
create policy project_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files'
    and (storage.foldername(name))[1] = 'projects' and (storage.foldername(name))[3] = 'media'
    and private.can_upload_media(private.try_uuid((storage.foldername(name))[2])));

grant execute on function private.can_upload_media(uuid) to authenticated;
revoke execute on function public.add_media(uuid, uuid, text, uuid, text, jsonb) from public, anon;
revoke execute on function public.set_media_featured(uuid, boolean) from public, anon;
revoke execute on function public.remove_media(uuid) from public, anon;
revoke execute on function public.remind_media(uuid, text, text) from public, anon;
grant execute on function public.add_media(uuid, uuid, text, uuid, text, jsonb) to authenticated;
grant execute on function public.set_media_featured(uuid, boolean) to authenticated;
grant execute on function public.remove_media(uuid) to authenticated;
grant execute on function public.remind_media(uuid, text, text) to authenticated;
