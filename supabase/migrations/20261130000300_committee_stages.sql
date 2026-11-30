-- مراحل اللجنة الأربع: التخطيط، ثم الإعداد، ثم التنفيذ (أثناء اللقاء)، ثم الإغلاق (بعد اللقاء).
-- مهام الإعداد والتنفيذ والإغلاق تتولد لكل لقاء من قوالب كل لجنة (تُعدل من الإعدادات)،
-- ومن بنود خطة اللجنة المعتمدة المربوطة بلقاء.

-- =====================================================================
-- القوالب
-- =====================================================================
create table public.committee_task_templates (
  id           uuid primary key default gen_random_uuid(),
  committee    public.committee not null,
  stage        text not null check (stage in ('prep', 'execution', 'closing')),
  title        text not null check (length(btrim(title)) between 3 and 150),
  description  text check (description is null or length(description) <= 500),
  output       text not null default 'check' check (output in ('check', 'text', 'image', 'video', 'pdf', 'link')),
  days_before  int not null default 0 check (days_before between 0 and 14),
  sort         int not null default 0,
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (stage = 'prep' or days_before = 0)
);
create index committee_task_templates_idx on public.committee_task_templates (committee, stage, sort);
create trigger committee_task_templates_touch before update on public.committee_task_templates
  for each row execute function private.touch_updated_at();
create trigger committee_task_templates_audit after insert or update or delete on public.committee_task_templates
  for each row execute function private.audit_settings_row();

-- بداية مقترحة، ويعدّلها مدير المشاريع من الإعدادات
insert into public.committee_task_templates (committee, stage, title, output, days_before, sort) values
  ('development', 'prep', 'تجهيز أدوات الجلسة وشرائحها', 'check', 1, 1),
  ('development', 'closing', 'كتابة ملاحظات الجلسة وما يحتاج تحسيناً', 'text', 0, 1),
  ('educational', 'prep', 'تجهيز الموقف التربوي وأدواته', 'check', 1, 1),
  ('educational', 'closing', 'رصد مؤشرات الملاحظة وكتابة الملاحظات', 'text', 0, 1),
  ('events', 'prep', 'تجهيز أدوات الفعالية', 'check', 1, 1),
  ('events', 'closing', 'تسجيل نتائج الفعالية ونقاطها', 'text', 0, 1),
  ('events', 'closing', 'جمع أدوات الفعالية', 'check', 0, 2),
  ('sports', 'prep', 'تجهيز الملعب والأدوات الرياضية', 'check', 0, 1),
  ('sports', 'execution', 'إدارة المباريات حسب الجدول', 'check', 0, 1),
  ('sports', 'closing', 'تسجيل نتائج المباريات', 'text', 0, 1),
  ('sports', 'closing', 'جمع الأدوات الرياضية', 'check', 0, 2),
  ('food', 'prep', 'تأكيد طلب الوجبة مع المطعم', 'check', 2, 1),
  ('food', 'execution', 'استلام الوجبة ومطابقة الكمية', 'check', 0, 1),
  ('food', 'execution', 'توزيع الوجبة ومراعاة الحالات الغذائية', 'check', 0, 2),
  ('food', 'closing', 'تنظيف مكان الوجبة', 'check', 0, 1),
  ('food', 'closing', 'تصوير فاتورة الوجبة', 'image', 0, 2),
  ('logistics', 'prep', 'التأكد من حجز احتياجات اللقاء', 'check', 2, 1),
  ('logistics', 'execution', 'تجهيز المكان قبل بداية اللقاء', 'check', 0, 1),
  ('logistics', 'closing', 'جمع الأغراض وإرجاعها للمستودع', 'check', 0, 1),
  ('logistics', 'closing', 'التأكد من نظافة المكان وتسليمه', 'check', 0, 2),
  ('motivation', 'prep', 'تجهيز الجوائز وأدوات التحفيز', 'check', 1, 1),
  ('motivation', 'execution', 'رصد النقاط أثناء اللقاء', 'check', 0, 1),
  ('motivation', 'closing', 'حصر نقاط اللقاء وإعلانها', 'text', 0, 1),
  ('media', 'prep', 'مراجعة متطلبات التغطية للقاء', 'check', 1, 1),
  ('media', 'execution', 'التصوير حسب متطلبات التغطية', 'check', 0, 1),
  ('media', 'closing', 'رفع صور اللقاء ومقاطعه', 'image', 0, 1),
  ('improvement', 'prep', 'متابعة حجوزات الضيوف والمستشارين', 'check', 2, 1),
  ('improvement', 'closing', 'متابعة تسليم التكليفات بين اللقاءات', 'check', 0, 1);

-- =====================================================================
-- المهام: المرحلة واللقاء والمصدر
-- =====================================================================
alter table public.tasks
  add column stage text check (stage in ('planning', 'prep', 'execution', 'closing')),
  add column meeting_id uuid references public.meetings (id) on delete set null,
  add column template_id uuid references public.committee_task_templates (id) on delete set null,
  add column plan_item_id uuid references public.committee_plan_items (id) on delete set null;
create index tasks_meeting_idx on public.tasks (meeting_id) where meeting_id is not null;
create unique index tasks_meeting_template_uq on public.tasks (meeting_id, template_id) where meeting_id is not null and template_id is not null;
create unique index tasks_plan_item_uq on public.tasks (plan_item_id) where plan_item_id is not null;

-- خطة اللجنة مهمة تخطيط
update public.tasks set stage = 'planning' where action_key = 'committee.plan';
create function private.task_stage() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.stage is null and new.action_key = 'committee.plan' then new.stage := 'planning'; end if;
  return new;
end $$;
create trigger tasks_stage before insert on public.tasks
  for each row execute function private.task_stage();

-- =====================================================================
-- التوليد
-- =====================================================================
create function private.meeting_tag(d date) returns text
language sql immutable set search_path = '' as $$
  select ' · لقاء ' || to_char(d, 'FMDD/FMMM')
$$;

-- مهام لقاء واحد: من القوالب ومن بنود الخطط المعتمدة. لا تُكرر ما وُلّد سابقاً
create function private.committee_meeting_tasks(p_meeting uuid, p_committee public.committee default null) returns int
language plpgsql security definer set search_path = '' as $$
declare g public.meetings; pr public.projects; c public.committee; v_head uuid; n int := 0; k int;
begin
  select * into g from public.meetings where id = p_meeting;
  if not found or g.held_at is not null or g.meeting_date < private.riyadh_today() then return 0; end if;
  select * into pr from public.projects where id = g.project_id;
  if pr.team_status <> 'approved' or pr.status in ('closed', 'archived', 'cancelled') then return 0; end if;
  foreach c in array pr.active_committees loop
    continue when p_committee is not null and c <> p_committee;
    select tm.user_id into v_head from public.team_members tm
     where tm.project_id = g.project_id and tm.committee = c and tm.is_head limit 1;
    v_head := coalesce(v_head, pr.leader_id);
    continue when v_head is null;

    insert into public.tasks (project_id, title, description, committee, assignee_id, outputs, due_on, source,
                              stage, meeting_id, template_id, created_by)
    select g.project_id, t.title || private.meeting_tag(g.meeting_date), t.description, c, v_head,
           jsonb_build_array(jsonb_build_object('type', t.output)), g.meeting_date - t.days_before, 'system',
           t.stage, g.id, t.id, private.effective_uid()
      from public.committee_task_templates t
     where t.committee = c and t.active
       and not exists (select 1 from public.tasks x where x.meeting_id = g.id and x.template_id = t.id);
    get diagnostics k = row_count; n := n + k;

    insert into public.tasks (project_id, title, committee, assignee_id, outputs, due_on, source,
                              stage, meeting_id, plan_item_id, created_by)
    select g.project_id,
           left(case when c in ('development', 'educational') then 'تقديم الجلسة: '
                     when c = 'events' then 'تنفيذ الفعالية: '
                     when c = 'food' then 'تقديم الوجبة: '
                     else 'تنفيذ: ' end || i.title, 180) || private.meeting_tag(g.meeting_date),
           c, v_head, '[{"type":"check"}]'::jsonb, g.meeting_date, 'system', 'execution', g.id, i.id, private.effective_uid()
      from public.committee_plan_items i
      join public.committee_plan_parts pp on pp.project_id = i.project_id and pp.committee = i.committee and pp.part = i.part
     where i.meeting_id = g.id and i.committee = c and pp.status = 'approved'
       and not exists (select 1 from public.tasks x where x.plan_item_id = i.id);
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;

-- كل اللقاءات القادمة في مشروع
create function private.project_committee_tasks(pid uuid, p_committee public.committee default null) returns int
language plpgsql security definer set search_path = '' as $$
declare g record; n int := 0;
begin
  for g in select id from public.meetings where project_id = pid and held_at is null and meeting_date >= private.riyadh_today() loop
    n := n + private.committee_meeting_tasks(g.id, p_committee);
  end loop;
  return n;
end $$;

-- لقاء جديد، أو تغيّر موعده، أو حُذف
create function private.meetings_tasks_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.committee_meeting_tasks(new.id);
    return new;
  elsif tg_op = 'UPDATE' then
    if new.meeting_date is distinct from old.meeting_date then
      update public.tasks t
         set due_on = new.meeting_date - coalesce((select tt.days_before from public.committee_task_templates tt where tt.id = t.template_id), 0),
             title = regexp_replace(t.title, ' · لقاء [0-9/]+$', '') || private.meeting_tag(new.meeting_date)
       where t.meeting_id = new.id and t.status in ('open', 'returned');
    end if;
    return new;
  else
    update public.tasks set status = 'cancelled' where meeting_id = old.id and status in ('open', 'returned');
    return old;
  end if;
end $$;
create trigger meetings_tasks_ins after insert on public.meetings
  for each row execute function private.meetings_tasks_sync();
create trigger meetings_tasks_upd after update of meeting_date on public.meetings
  for each row execute function private.meetings_tasks_sync();
create trigger meetings_tasks_del before delete on public.meetings
  for each row execute function private.meetings_tasks_sync();

-- اعتماد الفريق أو تغيّر اللجان المفعّلة
create function private.projects_tasks_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.team_status = 'approved'
     and (old.team_status is distinct from 'approved' or new.active_committees is distinct from old.active_committees) then
    perform private.project_committee_tasks(new.id);
  end if;
  return new;
end $$;
create trigger projects_tasks_sync after update of team_status, active_committees on public.projects
  for each row execute function private.projects_tasks_sync();

-- اعتماد جزء من خطة لجنة
create function private.plan_parts_tasks_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    perform private.project_committee_tasks(new.project_id, new.committee);
  end if;
  return new;
end $$;
create trigger plan_parts_tasks_sync after update of status on public.committee_plan_parts
  for each row execute function private.plan_parts_tasks_sync();

-- تطبيق القوالب على المشاريع القائمة (من الإعدادات بعد تعديلها)
create function public.apply_committee_templates() returns int
language plpgsql security definer set search_path = '' as $$
declare p record; n int := 0;
begin
  if not private.can_edit_templates() then
    raise exception 'تعديل القوالب لمدير المشاريع' using errcode = 'insufficient_privilege';
  end if;
  for p in select id, section, name from public.projects where team_status = 'approved' and status not in ('closed', 'archived', 'cancelled') loop
    continue when not private.is_admin_in(p.section);
    n := n + private.project_committee_tasks(p.id);
  end loop;
  perform private.write_audit('committee_templates.apply', 'committee_task_templates', null, jsonb_build_object('added', n), null);
  return n;
end $$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.committee_task_templates enable row level security;
create policy committee_task_templates_read on public.committee_task_templates for select to authenticated using (private.is_internal());
create policy committee_task_templates_write on public.committee_task_templates for all to authenticated
  using (private.can_edit_templates()) with check (private.can_edit_templates());
revoke all on public.committee_task_templates from anon;
grant select, insert, update, delete on public.committee_task_templates to authenticated;

revoke execute on function private.task_stage() from public, anon, authenticated;
revoke execute on function private.committee_meeting_tasks(uuid, public.committee) from public, anon, authenticated;
revoke execute on function private.project_committee_tasks(uuid, public.committee) from public, anon, authenticated;
revoke execute on function private.meetings_tasks_sync() from public, anon, authenticated;
revoke execute on function private.projects_tasks_sync() from public, anon, authenticated;
revoke execute on function private.plan_parts_tasks_sync() from public, anon, authenticated;
grant execute on function private.meeting_tag(date) to authenticated;
revoke execute on function public.apply_committee_templates() from public, anon;
grant execute on function public.apply_committee_templates() to authenticated;

-- المشاريع القائمة: مهام لقاءاتها القادمة
select private.project_committee_tasks(id) from public.projects
 where team_status = 'approved' and status not in ('closed', 'archived', 'cancelled');
