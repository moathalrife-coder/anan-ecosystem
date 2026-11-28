-- =====================================================================
-- منظومة عنان — المرحلة 4 (أ): الجدول وبرنامج اللقاء
-- جدول اللقاءات (يوم، تاريخ، بداية، نهاية، مكان، إعداد وإغلاق للفريق)،
-- وبرنامج اللقاء بفقرات متتالية: قالب عام للمشروع، ولكل لقاء برنامج خاص
-- اختياري. مجموع الفقرات لا يتجاوز وقت اللقاء أبداً. الإرسال للفريق يُكمل
-- متطلب «الجدول مُرسل» ويُغلق مهمة قائد المشروع.
-- =====================================================================

-- إعدادات جدول المشروع: الوقت الافتراضي (القالب العام) ومقر اللقاءات والإرسال
create table public.project_schedules (
  project_id          uuid primary key references public.projects (id) on delete cascade,
  section             public.section not null,
  start_min           int not null default 960 check (start_min between 360 and 1410 and start_min % 15 = 0),
  end_min             int not null default 1320 check (end_min between 375 and 1440 and end_min % 15 = 0),
  prep_min            int not null default 60 check (prep_min in (0, 30, 45, 60, 90, 120)),
  close_min           int not null default 30 check (close_min in (0, 15, 30, 45, 60)),
  base_place          text,
  sent_version        int not null default 0,
  sent_at             timestamptz,
  changed_since_sent  boolean not null default false,
  updated_at          timestamptz not null default now(),
  check (end_min > start_min)
);
create trigger project_schedules_section before insert or update on public.project_schedules
  for each row execute function private.team_member_section();
create trigger project_schedules_touch before update on public.project_schedules
  for each row execute function private.touch_updated_at();

create table public.meetings (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  section       public.section not null,
  meeting_date  date not null,
  start_min     int not null check (start_min between 360 and 1410 and start_min % 15 = 0),
  end_min       int not null check (end_min between 375 and 1440 and end_min % 15 = 0),
  prep_min      int not null default 0 check (prep_min in (0, 30, 45, 60, 90, 120)),
  close_min     int not null default 0 check (close_min in (0, 15, 30, 45, 60)),
  place         text,                        -- فارغ = مقر اللقاءات
  own_program   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (end_min > start_min)
);
create index meetings_project_idx on public.meetings (project_id, meeting_date, start_min);
create trigger meetings_section before insert or update on public.meetings
  for each row execute function private.team_member_section();
create trigger meetings_touch before update on public.meetings
  for each row execute function private.touch_updated_at();

-- الفقرات: meeting_id فارغ = القالب العام للمشروع
create table public.program_segments (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  section       public.section not null,
  meeting_id    uuid references public.meetings (id) on delete cascade,
  sort          int not null,
  title         text not null check (length(btrim(title)) > 1),
  type_id       uuid references public.template_items (id) on delete set null,
  duration_min  int not null check (duration_min between 15 and 180 and duration_min % 15 = 0),
  committee     public.committee,              -- فارغ = قيادة المشروع
  note          text
);
create index program_segments_idx on public.program_segments (project_id, meeting_id, sort);
create trigger program_segments_section before insert or update on public.program_segments
  for each row execute function private.team_member_section();

-- كل مشروع له إعدادات جدول
insert into public.project_schedules (project_id, section)
select id, section from public.projects on conflict do nothing;

create function private.project_schedule_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.project_schedules (project_id, section) values (new.id, new.section) on conflict do nothing;
  return new;
end $$;
create trigger projects_schedule_row after insert on public.projects
  for each row execute function private.project_schedule_row();

-- أول مهام قائد المشروع بعد التعميد: الجدول، ثم الفريق
create or replace function private.project_first_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.proposal_id is not null and new.leader_id is not null then
    perform private.system_task(new.id, 'إعداد الجدول وإرساله للفريق', null, new.leader_id, 'schedule.send',
                                (current_date + 7), 'ضع مواعيد اللقاءات وبرنامج اللقاء، ثم أرسله للفريق لتخطط عليه اللجان.');
    perform private.system_task(new.id, 'اختيار الفريق ورفعه للاعتماد', null, new.leader_id, 'team.submit',
                                (current_date + 7), 'اختر لكل لجنة مشرفيها ومسؤولها من الدليل، ثم ارفع الفريق لاعتماد قائد المرحلة.');
  end if;
  return new;
end $$;

-- المشاريع القائمة: مهمة الجدول لقائدها إن لم تُنشأ
insert into public.tasks (project_id, title, description, assignee_id, outputs, action_key, due_on, source)
select p.id, 'إعداد الجدول وإرساله للفريق', 'ضع مواعيد اللقاءات وبرنامج اللقاء، ثم أرسله للفريق لتخطط عليه اللجان.',
       p.leader_id, '[{"type":"action"}]'::jsonb, 'schedule.send', current_date + 7, 'system'
  from public.projects p
 where p.proposal_id is not null and p.leader_id is not null and p.status = 'active'
   and not exists (select 1 from public.tasks t where t.project_id = p.id and t.action_key = 'schedule.send');

-- ---------------------------------------------------------------------
-- أدوات
-- ---------------------------------------------------------------------
create function private.schedule_editor(p_project uuid) returns public.projects
language plpgsql stable security definer set search_path = '' as $$
declare pr public.projects;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'تعديل الجدول لقائد المشروع' using errcode = 'insufficient_privilege';
  end if;
  return pr;
end $$;

create function private.schedule_touched(p_project uuid) returns void
language sql security definer set search_path = '' as $$
  update public.project_schedules set changed_since_sent = (sent_version > 0) where project_id = p_project
$$;

-- طول برنامج لقاء (أو القالب إن لم يكن له برنامج خاص)
create function private.program_length(p_project uuid, p_meeting uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(s.duration_min), 0)::int from public.program_segments s
   where s.project_id = p_project
     and s.meeting_id is not distinct from (
       case when p_meeting is not null and (select m.own_program from public.meetings m where m.id = p_meeting)
            then p_meeting end)
$$;

-- ---------------------------------------------------------------------
-- RPC
-- ---------------------------------------------------------------------

-- وقت القالب العام ومقر اللقاءات
create function public.save_schedule_defaults(p_project uuid, p_start int, p_end int, p_prep int, p_close int, p_base_place text)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.projects;
begin
  pr := private.schedule_editor(p_project);
  update public.project_schedules
     set start_min = p_start, end_min = p_end, prep_min = p_prep, close_min = p_close,
         base_place = nullif(btrim(p_base_place), '')
   where project_id = p_project;
  perform private.schedule_touched(p_project);
  perform private.write_audit('schedule.defaults', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'start', p_start, 'end', p_end), null, pr.section);
end $$;

-- إضافة لقاء أو تعديله. p_meeting فارغ = لقاء جديد بوقت القالب إن لم يُحدَّد
create function public.save_meeting(p_project uuid, p_meeting uuid, p_date date, p_start int, p_end int,
                                    p_prep int, p_close int, p_place text, p_notify_logistics boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_id uuid; v_head uuid; v_place text := nullif(btrim(p_place), '');
begin
  pr := private.schedule_editor(p_project);
  if p_date is null then
    raise exception 'حدد تاريخ اللقاء' using errcode = 'check_violation';
  end if;
  if p_meeting is null then
    insert into public.meetings (project_id, meeting_date, start_min, end_min, prep_min, close_min, place)
    values (p_project, p_date, p_start, p_end, p_prep, p_close, v_place)
    returning id into v_id;
  else
    update public.meetings
       set meeting_date = p_date, start_min = p_start, end_min = p_end, prep_min = p_prep, close_min = p_close, place = v_place
     where id = p_meeting and project_id = p_project
    returning id into v_id;
    if v_id is null then
      raise exception 'اللقاء غير موجود' using errcode = 'check_violation';
    end if;
  end if;

  -- مكان جديد: مهمة فحص للجنة اللوجستية (مسؤولها، أو قائد المشروع إن لم يُعيَّن)
  if v_place is not null and p_notify_logistics then
    select tm.user_id into v_head from public.team_members tm
     where tm.project_id = p_project and tm.committee = 'logistics' and tm.is_head limit 1;
    insert into public.tasks (project_id, title, description, committee, assignee_id, outputs, due_on, source, created_by)
    values (p_project, 'فحص موقع لقاء: ' || v_place,
            'لقاء بتاريخ ' || to_char(p_date, 'YYYY/MM/DD') || '. افحص الموقع بقالب فحص المواقع قبل اللقاء.',
            'logistics', coalesce(v_head, pr.leader_id), '[{"type":"check"}]'::jsonb,
            greatest(current_date, p_date - 7), 'system', private.effective_uid());
    perform private.notify(coalesce(v_head, pr.leader_id), 'task.assigned', 'مهمة جديدة: فحص موقع لقاء', pr.name,
                           '/projects/' || p_project || '/tasks');
  end if;

  perform private.schedule_touched(p_project);
  perform private.write_audit('schedule.meeting', 'meetings', v_id::text,
    jsonb_build_object('project', p_project, 'date', p_date, 'start', p_start, 'end', p_end, 'place', v_place), null, pr.section);
  return v_id;
end $$;

create function public.delete_meeting(p_meeting uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meetings; pr public.projects;
begin
  select * into m from public.meetings where id = p_meeting;
  if not found then raise exception 'اللقاء غير موجود' using errcode = 'check_violation'; end if;
  pr := private.schedule_editor(m.project_id);
  delete from public.meetings where id = p_meeting;
  perform private.schedule_touched(m.project_id);
  perform private.write_audit('schedule.meeting_delete', 'meetings', p_meeting::text,
    jsonb_build_object('project', m.project_id, 'date', m.meeting_date), null, pr.section);
end $$;

-- حفظ برنامج كامل (القالب أو لقاء). لا يُحفظ إن تجاوز وقت اللقاء
create function public.save_program(p_project uuid, p_meeting uuid, p_segments jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_cap int; v_total int; s jsonb; i int := 0;
begin
  pr := private.schedule_editor(p_project);
  if jsonb_typeof(coalesce(p_segments, 'null'::jsonb)) <> 'array' then
    raise exception 'البرنامج غير صحيح' using errcode = 'check_violation';
  end if;
  if p_meeting is null then
    select end_min - start_min into v_cap from public.project_schedules where project_id = p_project;
  else
    select end_min - start_min into v_cap from public.meetings where id = p_meeting and project_id = p_project;
    if v_cap is null then raise exception 'اللقاء غير موجود' using errcode = 'check_violation'; end if;
  end if;

  select coalesce(sum((x->>'duration_min')::int), 0) into v_total from jsonb_array_elements(p_segments) x;
  if v_total > v_cap then
    raise exception 'البرنامج أطول من وقت اللقاء. اختصر فقرة أو مدّد وقت اللقاء' using errcode = 'check_violation';
  end if;

  delete from public.program_segments where project_id = p_project and meeting_id is not distinct from p_meeting;
  for s in select * from jsonb_array_elements(p_segments) loop
    i := i + 1;
    insert into public.program_segments (project_id, meeting_id, sort, title, type_id, duration_min, committee, note)
    values (p_project, p_meeting, i, btrim(s->>'title'), nullif(s->>'type_id', '')::uuid, (s->>'duration_min')::int,
            nullif(s->>'committee', '')::public.committee, nullif(btrim(coalesce(s->>'note', '')), ''));
  end loop;
  if p_meeting is not null then
    update public.meetings set own_program = true where id = p_meeting;
  end if;
  perform private.schedule_touched(p_project);
  perform private.write_audit('schedule.program', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'meeting', p_meeting, 'segments', i, 'minutes', v_total), null, pr.section);
end $$;

-- إرجاع لقاء للقالب العام
create function public.reset_program(p_meeting uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meetings; pr public.projects;
begin
  select * into m from public.meetings where id = p_meeting;
  if not found then raise exception 'اللقاء غير موجود' using errcode = 'check_violation'; end if;
  pr := private.schedule_editor(m.project_id);
  delete from public.program_segments where meeting_id = p_meeting;
  update public.meetings set own_program = false where id = p_meeting;
  perform private.schedule_touched(m.project_id);
  perform private.write_audit('schedule.program_reset', 'meetings', p_meeting::text, jsonb_build_object('project', m.project_id), null, pr.section);
end $$;

-- إرسال الجدول: p_to من ('members', 'heads', 'stage_leader')
create function public.send_schedule(p_project uuid, p_to text[], p_note text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; sc public.project_schedules; v_title text; v_over int; v_users uuid[];
begin
  pr := private.schedule_editor(p_project);
  select * into sc from public.project_schedules where project_id = p_project for update;
  if not exists (select 1 from public.meetings where project_id = p_project) then
    raise exception 'أضف لقاءً واحداً على الأقل قبل الإرسال' using errcode = 'check_violation';
  end if;
  select count(*) into v_over from public.meetings m
   where m.project_id = p_project and private.program_length(p_project, m.id) > m.end_min - m.start_min;
  if v_over > 0 then
    raise exception 'في الجدول لقاء برنامجه أطول من وقته. صحّحه قبل الإرسال' using errcode = 'check_violation';
  end if;
  if coalesce(array_length(p_to, 1), 0) = 0 or exists (select 1 from unnest(p_to) x where x not in ('members', 'heads', 'stage_leader')) then
    raise exception 'اختر من يصله الجدول' using errcode = 'check_violation';
  end if;

  update public.project_schedules
     set sent_version = sent_version + 1, sent_at = now(), changed_since_sent = false
   where project_id = p_project
  returning * into sc;

  v_title := case when sc.sent_version = 1 then 'الجدول جاهز: ' else 'تحديث الجدول: ' end || pr.name;
  select array_agg(distinct u) into v_users from (
    select tm.user_id u from public.team_members tm
     where tm.project_id = p_project and ('members' = any (p_to) or ('heads' = any (p_to) and tm.is_head))
    union
    select pr.stage_leader_id where 'stage_leader' = any (p_to)
  ) x where u is not null and u is distinct from private.effective_uid();
  perform private.notify(u, 'schedule.sent', v_title, nullif(btrim(p_note), ''), '/projects/' || p_project || '/schedule')
     from unnest(coalesce(v_users, '{}')) u;

  perform private.fire_event(p_project, 'schedule.sent');
  perform private.complete_action(p_project, 'schedule.send');
  perform private.write_audit('schedule.send', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'version', sc.sent_version, 'to', p_to, 'recipients', coalesce(array_length(v_users, 1), 0)), null, pr.section);
  return sc.sent_version;
end $$;

-- =====================================================================
-- RLS: القراءة لمن يرى المشروع، والكتابة عبر الدوال فقط
-- =====================================================================
alter table public.project_schedules enable row level security;
alter table public.meetings enable row level security;
alter table public.program_segments enable row level security;

create policy project_schedules_read on public.project_schedules for select to authenticated
  using (private.can_view_project(project_id));
create policy meetings_read on public.meetings for select to authenticated
  using (private.can_view_project(project_id));
create policy program_segments_read on public.program_segments for select to authenticated
  using (private.can_view_project(project_id));

revoke all on public.project_schedules, public.meetings, public.program_segments from anon;
grant select on public.project_schedules, public.meetings, public.program_segments to authenticated;

revoke execute on all functions in schema private from public, anon;
revoke execute on function private.schedule_editor(uuid) from authenticated;
revoke execute on function private.schedule_touched(uuid) from authenticated;
revoke execute on function private.project_schedule_row() from authenticated;
grant execute on function private.program_length(uuid, uuid) to authenticated;

revoke execute on function public.save_schedule_defaults(uuid, int, int, int, int, text) from public, anon;
revoke execute on function public.save_meeting(uuid, uuid, date, int, int, int, int, text, boolean) from public, anon;
revoke execute on function public.delete_meeting(uuid) from public, anon;
revoke execute on function public.save_program(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.reset_program(uuid) from public, anon;
revoke execute on function public.send_schedule(uuid, text[], text) from public, anon;
grant execute on function public.save_schedule_defaults(uuid, int, int, int, int, text) to authenticated;
grant execute on function public.save_meeting(uuid, uuid, date, int, int, int, int, text, boolean) to authenticated;
grant execute on function public.delete_meeting(uuid) to authenticated;
grant execute on function public.save_program(uuid, uuid, jsonb) to authenticated;
grant execute on function public.reset_program(uuid) to authenticated;
grant execute on function public.send_schedule(uuid, text[], text) to authenticated;
