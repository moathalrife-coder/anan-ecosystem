-- =====================================================================
-- منظومة عنان — المرحلة 4 (ب ٣): المكتبات المشتركة وأدوات اللجان
-- 1) مكتبات مشتركة بين كل المشاريع: دليل المطاعم، ودليل المستشارين
--    والمدربين، ومكتبة أنشطة الفعاليات. لكل عنصر تقييم من كل مشروع تعامل معه.
-- 2) فحص المواقع بقوالب الإعدادات (site_check حسب نوع الموقع).
-- 3) تحويل متطلبات الإعلام إلى مهام لكل لقاء.
-- =====================================================================

create table public.library_entries (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('restaurant', 'consultant', 'activity')),
  title       text not null check (length(btrim(title)) > 1),
  data        jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  project_id  uuid references public.projects (id) on delete set null, -- المشروع الذي أُضيف منه
  created_by  uuid references public.profiles (id),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index library_entries_kind_idx on public.library_entries (kind, active, title);
create trigger library_entries_touch before update on public.library_entries
  for each row execute function private.touch_updated_at();

create table public.library_ratings (
  entry_id    uuid not null references public.library_entries (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  rating      text not null check (rating in ('أ', 'ب', 'ج', 'د')),
  note        text check (note is null or length(note) <= 1000),
  rated_by    uuid references public.profiles (id),
  rated_at    timestamptz not null default now(),
  primary key (entry_id, project_id)
);

-- لجنة كل مكتبة: من يضيف ويقيّم
create function private.library_committees(k text) returns public.committee[]
language sql immutable set search_path = '' as $$
  select case k
    when 'restaurant' then array['food']::public.committee[]
    when 'consultant' then array['development', 'improvement']::public.committee[]
    when 'activity'   then array['events', 'sports']::public.committee[]
  end
$$;

create function private.can_write_library(pid uuid, k text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_templates()
      or (pid is not null and exists (select 1 from unnest(private.library_committees(k)) c where private.can_write_plan(pid, c)))
$$;

create function public.save_library_entry(p_project uuid, p_kind text, p_entry uuid, p_title text, p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare e public.library_entries; v_id uuid;
begin
  if p_kind is null or private.library_committees(p_kind) is null then
    raise exception 'مكتبة غير معروفة' using errcode = 'check_violation';
  end if;
  if not private.can_write_library(p_project, p_kind) then
    raise exception 'الإضافة للمكتبة لأعضاء لجنتها' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_title, ''))) < 2 then
    raise exception 'اكتب الاسم' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(coalesce(p_data, '{}'::jsonb)) <> 'object' or length(coalesce(p_data, '{}'::jsonb)::text) > 20000 then
    raise exception 'بيانات غير صالحة' using errcode = 'check_violation';
  end if;
  if p_entry is null then
    insert into public.library_entries (kind, title, data, project_id, created_by)
    values (p_kind, btrim(p_title), coalesce(p_data, '{}'::jsonb), p_project, private.effective_uid())
    returning id into v_id;
  else
    select * into e from public.library_entries where id = p_entry and kind = p_kind;
    if not found then raise exception 'العنصر غير موجود' using errcode = 'check_violation'; end if;
    if e.created_by is distinct from private.effective_uid() and not private.can_edit_templates() then
      raise exception 'يعدّله من أضافه أو مدير المشاريع' using errcode = 'insufficient_privilege';
    end if;
    update public.library_entries set title = btrim(p_title), data = coalesce(p_data, '{}'::jsonb) where id = p_entry
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- إخفاء عنصر من المكتبة (لا حذف، ليبقى تاريخ التقييمات)
create function public.archive_library_entry(p_entry uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.library_entries;
begin
  select * into e from public.library_entries where id = p_entry;
  if not found then raise exception 'العنصر غير موجود' using errcode = 'check_violation'; end if;
  if e.created_by is distinct from private.effective_uid() and not private.can_edit_templates() then
    raise exception 'يحذفه من أضافه أو مدير المشاريع' using errcode = 'insufficient_privilege';
  end if;
  update public.library_entries set active = false where id = p_entry;
end $$;

create function public.rate_library_entry(p_project uuid, p_entry uuid, p_rating text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.library_entries;
begin
  select * into e from public.library_entries where id = p_entry and active;
  if not found then raise exception 'العنصر غير موجود' using errcode = 'check_violation'; end if;
  if p_project is null or not exists (select 1 from unnest(private.library_committees(e.kind)) c where private.can_write_plan(p_project, c)) then
    raise exception 'التقييم لأعضاء اللجنة في المشروع' using errcode = 'insufficient_privilege';
  end if;
  if p_rating not in ('أ', 'ب', 'ج', 'د') then
    raise exception 'اختر التقييم' using errcode = 'check_violation';
  end if;
  insert into public.library_ratings (entry_id, project_id, rating, note, rated_by)
  values (p_entry, p_project, p_rating, nullif(btrim(coalesce(p_note, '')), ''), private.effective_uid())
  on conflict (entry_id, project_id) do update
    set rating = excluded.rating, note = excluded.note, rated_by = excluded.rated_by, rated_at = now();
end $$;

-- ---------------------------------------------------------------------
-- فحص المواقع
-- ---------------------------------------------------------------------
create table public.site_checks (
  item_id     uuid not null references public.committee_plan_items (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  section     public.section not null,
  check_title text not null check (length(btrim(check_title)) > 1),
  ok          boolean not null,
  note        text check (note is null or length(note) <= 1000),
  fixer       text check (fixer is null or fixer in ('صاحب الموقع', 'قائد المشروع', 'مسؤول اللوجستية')),
  checked_by  uuid references public.profiles (id),
  checked_at  timestamptz not null default now(),
  primary key (item_id, check_title)
);
create trigger site_checks_section before insert or update on public.site_checks
  for each row execute function private.team_member_section();

-- حفظ نتيجة الفحص كاملة: [{title, ok, note, fixer}]. الفحص ميداني فلا يقفله اعتماد الخطة.
create function public.save_site_checks(p_item uuid, p_checks jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare it public.committee_plan_items; x jsonb; pr public.projects; v_issues int;
begin
  select * into it from public.committee_plan_items where id = p_item;
  if not found or it.committee <> 'logistics' or it.part <> 'sites' then
    raise exception 'الموقع غير موجود' using errcode = 'check_violation';
  end if;
  if not private.can_write_plan(it.project_id, 'logistics') then
    raise exception 'فحص المواقع للجنة اللوجستية' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_checks) <> 'array' or jsonb_array_length(p_checks) > 60 then
    raise exception 'بيانات الفحص غير صالحة' using errcode = 'check_violation';
  end if;
  delete from public.site_checks where item_id = p_item;
  for x in select * from jsonb_array_elements(p_checks) loop
    if x->>'ok' is null then continue; end if;
    insert into public.site_checks (item_id, project_id, check_title, ok, note, fixer, checked_by)
    values (p_item, it.project_id, btrim(x->>'title'), (x->>'ok')::boolean,
            nullif(btrim(coalesce(x->>'note', '')), ''), nullif(x->>'fixer', ''), private.effective_uid());
  end loop;
  -- ما يحتاج معالجة من قائد المشروع يصله إشعاراً
  select count(*) into v_issues from public.site_checks where item_id = p_item and not ok and fixer = 'قائد المشروع';
  if v_issues > 0 then
    select * into pr from public.projects where id = it.project_id;
    perform private.notify(pr.leader_id, 'site.issue', 'بند في فحص موقع يحتاج معالجتك: ' || it.title, null,
                           '/projects/' || it.project_id || '/committees/logistics');
  end if;
end $$;

-- تعديل قالب فحص نوع موقع: مدير المشاريع (أو صلاحية القوالب) ومسؤول اللوجستية
create function private.can_edit_site_templates(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_templates()
      or (pid is not null and exists (select 1 from public.team_members tm
           where tm.project_id = pid and tm.committee = 'logistics' and tm.is_head and tm.user_id = private.effective_uid()))
$$;

create function public.add_site_check_template(p_project uuid, p_type text, p_title text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_sort int;
begin
  if not private.can_edit_site_templates(p_project) then
    raise exception 'تعديل القالب لمدير المشاريع ومسؤول اللوجستية' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_type, ''))) < 2 or length(btrim(coalesce(p_title, ''))) < 2 then
    raise exception 'اكتب البند' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.template_items where kind = 'site_check' and active
              and group_label = btrim(p_type) and title = btrim(p_title)) then
    raise exception 'البند موجود في قالب هذا النوع' using errcode = 'unique_violation';
  end if;
  select coalesce(max(sort), 0) + 1 into v_sort from public.template_items where kind = 'site_check' and group_label = btrim(p_type);
  insert into public.template_items (kind, group_label, title, sort) values ('site_check', btrim(p_type), btrim(p_title), v_sort)
  returning id into v_id;
  return v_id;
end $$;

create function public.remove_site_check_template(p_project uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_edit_site_templates(p_project) then
    raise exception 'تعديل القالب لمدير المشاريع ومسؤول اللوجستية' using errcode = 'insufficient_privilege';
  end if;
  update public.template_items set active = false where id = p_id and kind = 'site_check';
  if not found then raise exception 'البند غير موجود' using errcode = 'check_violation'; end if;
end $$;

-- ---------------------------------------------------------------------
-- متطلبات الإعلام ← مهام لكل لقاء
-- ---------------------------------------------------------------------
create function public.generate_media_tasks(p_project uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; it public.committee_plan_items; m record; v_head uuid; v_n int := 0;
        v_type text; v_title text; v_due date; v_desc text;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_submit_plan(p_project, 'media') then
    raise exception 'تحويل المتطلبات لمهام لقائد المشروع أو مسؤول الإعلامية' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.committee_plan_parts where project_id = p_project and committee = 'media'
                  and part = 'coverage' and status = 'approved') then
    raise exception 'تُحوَّل المتطلبات لمهام بعد اعتمادها' using errcode = 'check_violation';
  end if;
  select tm.user_id into v_head from public.team_members tm
   where tm.project_id = p_project and tm.committee = 'media' and tm.is_head limit 1;
  v_head := coalesce(v_head, pr.leader_id);
  if v_head is null then raise exception 'لا مسؤول للإعلامية ولا قائد للمشروع' using errcode = 'check_violation'; end if;

  for it in select * from public.committee_plan_items where project_id = p_project and committee = 'media' and part = 'coverage' order by sort loop
    v_type := case it.data->>'kind' when 'مونتاج' then 'video' when 'تصوير سناب' then 'video' else 'image' end;
    v_desc := nullif(concat_ws(E'\n',
                case when it.data ? 'count' then 'العدد: ' || (it.data->>'count') end,
                case when jsonb_typeof(it.data->'recs') = 'array'
                     then 'التوصيات: ' || (select string_agg(r, '، ') from jsonb_array_elements_text(it.data->'recs') r) end), '');
    for m in
      select mt.id, mt.meeting_date, row_number() over (order by mt.meeting_date, mt.start_min) n
        from public.meetings mt where mt.project_id = p_project
    loop
      if it.meeting_id is not null and m.id <> it.meeting_id then continue; end if;
      if it.meeting_id is null and coalesce(it.data->>'every', 'لقاء') <> 'لقاء' then continue; end if;
      v_title := left(it.title, 150) || ' · اللقاء ' || m.n;
      v_due := m.meeting_date;
      if not exists (select 1 from public.tasks t where t.project_id = p_project and t.committee = 'media'
                      and t.title = v_title and t.due_on is not distinct from v_due and t.status <> 'cancelled') then
        insert into public.tasks (project_id, title, description, committee, assignee_id, outputs, due_on, source, created_by)
        values (p_project, v_title, v_desc, 'media', v_head, jsonb_build_array(jsonb_build_object('type', v_type)),
                v_due, 'system', private.effective_uid());
        v_n := v_n + 1;
      end if;
    end loop;
    -- متطلب للمشروع كاملاً: مهمة واحدة بنهاية المشروع
    if it.meeting_id is null and it.data->>'every' = 'المشروع كاملاً' then
      v_title := left(it.title, 180);
      if not exists (select 1 from public.tasks t where t.project_id = p_project and t.committee = 'media'
                      and t.title = v_title and t.status <> 'cancelled') then
        insert into public.tasks (project_id, title, description, committee, assignee_id, outputs, due_on, source, created_by)
        values (p_project, v_title, v_desc, 'media', v_head, jsonb_build_array(jsonb_build_object('type', v_type)),
                pr.ends_on, 'system', private.effective_uid());
        v_n := v_n + 1;
      end if;
    end if;
  end loop;
  if v_n > 0 then
    perform private.notify(v_head, 'task.assigned', 'مهام إعلامية جديدة: ' || pr.name, v_n || ' مهمة رفع مواد',
                           '/projects/' || p_project || '/tasks');
  end if;
  return v_n;
end $$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.library_entries enable row level security;
alter table public.library_ratings enable row level security;
alter table public.site_checks enable row level security;
create policy library_entries_read on public.library_entries for select to authenticated using (private.is_internal());
create policy library_ratings_read on public.library_ratings for select to authenticated using (private.is_internal());
create policy site_checks_read on public.site_checks for select to authenticated using (private.can_view_project(project_id));

revoke all on public.library_entries, public.library_ratings, public.site_checks from anon;
grant select on public.library_entries, public.library_ratings, public.site_checks to authenticated;

revoke execute on all functions in schema private from public, anon;
grant execute on function private.library_committees(text) to authenticated;
grant execute on function private.can_write_library(uuid, text) to authenticated;
grant execute on function private.can_edit_site_templates(uuid) to authenticated;

revoke execute on function public.save_library_entry(uuid, text, uuid, text, jsonb) from public, anon;
revoke execute on function public.archive_library_entry(uuid) from public, anon;
revoke execute on function public.rate_library_entry(uuid, uuid, text, text) from public, anon;
revoke execute on function public.save_site_checks(uuid, jsonb) from public, anon;
revoke execute on function public.add_site_check_template(uuid, text, text) from public, anon;
revoke execute on function public.remove_site_check_template(uuid, uuid) from public, anon;
revoke execute on function public.generate_media_tasks(uuid) from public, anon;
grant execute on function public.save_library_entry(uuid, text, uuid, text, jsonb) to authenticated;
grant execute on function public.archive_library_entry(uuid) to authenticated;
grant execute on function public.rate_library_entry(uuid, uuid, text, text) to authenticated;
grant execute on function public.save_site_checks(uuid, jsonb) to authenticated;
grant execute on function public.add_site_check_template(uuid, text, text) to authenticated;
grant execute on function public.remove_site_check_template(uuid, uuid) to authenticated;
grant execute on function public.generate_media_tasks(uuid) to authenticated;
