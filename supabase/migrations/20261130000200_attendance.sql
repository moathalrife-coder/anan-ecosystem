-- المرحلة 7 (ب): شاشة المشرف الميدانية، وحضور المشاركين في اللقاءات، وملاحظات المشاركين، وإنهاء اللقاء.
-- الكتابة عبر دوال فقط، والقراءة بـ RLS.

-- =====================================================================
-- الجداول
-- =====================================================================
alter table public.meetings
  add column held_at timestamptz,
  add column held_by uuid references public.profiles (id);

create table public.attendance (
  meeting_id      uuid not null references public.meetings (id) on delete cascade,
  participant_id  uuid not null references public.participants (id) on delete cascade,
  project_id      uuid not null references public.projects (id) on delete cascade,
  section         public.section not null,
  state           text not null check (state in ('present', 'absent', 'late')),
  marked_by       uuid references public.profiles (id),
  marked_at       timestamptz not null default now(),
  primary key (meeting_id, participant_id)
);
create index attendance_participant_idx on public.attendance (participant_id);
create index attendance_project_idx on public.attendance (project_id, meeting_id);
create trigger attendance_section before insert or update on public.attendance
  for each row execute function private.team_member_section();

create table public.participant_notes (
  id              uuid primary key default gen_random_uuid(),
  participant_id  uuid not null references public.participants (id) on delete cascade,
  project_id      uuid not null references public.projects (id) on delete cascade,
  section         public.section not null,
  meeting_id      uuid references public.meetings (id) on delete set null,
  body            text not null check (length(btrim(body)) between 2 and 500),
  created_by      uuid references public.profiles (id),
  created_at      timestamptz not null default now()
);
create index participant_notes_idx on public.participant_notes (participant_id, created_at);
create trigger participant_notes_section before insert or update on public.participant_notes
  for each row execute function private.team_member_section();

-- =====================================================================
-- المساعدات
-- =====================================================================
create function private.riyadh_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Riyadh')::date
$$;

-- من يسجل حضور المشارك: قيادة المشروع، ومشرف مجموعته
create function private.can_mark_participant(pid uuid, gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_manage_participants(pid) or private.is_group_supervisor(gid)
$$;

-- كل اللقاءات منفذة (لكل لقاء حضور مسجل وأُنهي)
create function private.meetings_check(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.meetings where project_id = pid)
     and not exists (select 1 from public.meetings where project_id = pid and held_at is null) then
    perform private.fire_event(pid, 'meetings.all_done');
  end if;
end $$;

-- لا يُحذف لقاء سُجل فيه حضور
create function private.meeting_delete_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.held_at is not null or exists (select 1 from public.attendance where meeting_id = old.id) then
    raise exception 'سُجل حضور في هذا اللقاء؛ لا يُحذف' using errcode = 'check_violation';
  end if;
  return old;
end $$;
create trigger meetings_delete_guard before delete on public.meetings
  for each row when (pg_trigger_depth() = 0) execute function private.meeting_delete_guard();

-- =====================================================================
-- الحضور
-- =====================================================================
-- p_marks: {participant_id: present|absent|late|null}، و null يمسح التسجيل
create function public.mark_attendance(p_meeting uuid, p_marks jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare g public.meetings; pr public.projects; x record; v_pid uuid; v_gid uuid; n int := 0;
begin
  select * into g from public.meetings where id = p_meeting;
  if not found then raise exception 'اللقاء غير موجود' using errcode = 'check_violation'; end if;
  select * into pr from public.projects where id = g.project_id;
  if pr.status <> 'active' then
    raise exception 'المشروع ليس قائماً' using errcode = 'check_violation';
  end if;
  if g.meeting_date > private.riyadh_today() then
    raise exception 'يُسجل الحضور يوم اللقاء' using errcode = 'check_violation';
  end if;
  if g.held_at is not null and not private.can_manage_participants(g.project_id) then
    raise exception 'أُنهي اللقاء؛ التعديل لقائد المشروع' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_marks) <> 'object' then
    raise exception 'بيانات الحضور غير صالحة' using errcode = 'check_violation';
  end if;
  for x in select key, value #>> '{}' v from jsonb_each(p_marks) loop
    v_pid := private.try_uuid(x.key);
    select p.group_id into v_gid from public.participants p
     where p.id = v_pid and p.project_id = g.project_id and p.status = 'active';
    if not found then
      raise exception 'المشارك ليس من هذا المشروع' using errcode = 'check_violation';
    end if;
    if not private.can_mark_participant(g.project_id, v_gid) then
      raise exception 'يسجل الحضور مشرف المجموعة وقيادة المشروع' using errcode = 'insufficient_privilege';
    end if;
    if x.v is null then
      delete from public.attendance where meeting_id = p_meeting and participant_id = v_pid;
    elsif x.v in ('present', 'absent', 'late') then
      insert into public.attendance (meeting_id, participant_id, project_id, state, marked_by)
      values (p_meeting, v_pid, g.project_id, x.v, private.effective_uid())
      on conflict (meeting_id, participant_id) do update
        set state = excluded.state, marked_by = excluded.marked_by, marked_at = now();
    else
      raise exception 'حالة حضور غير صالحة' using errcode = 'check_violation';
    end if;
    n := n + 1;
  end loop;
  if n > 0 then
    update public.tasks set status = 'done', done_at = now(), done_by = private.effective_uid()
     where project_id = g.project_id and action_key = 'attendance.record' and status in ('open', 'returned')
       and assignee_id = private.effective_uid();
  end if;
  return n;
end $$;

-- إنهاء اللقاء: بعد تسجيل حضور كل المشاركين
create function public.finish_meeting(p_meeting uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.meetings; v_left int;
begin
  select * into g from public.meetings where id = p_meeting;
  if not found or not private.can_manage_participants(g.project_id) then
    raise exception 'ينهي اللقاء قائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if g.held_at is not null then
    raise exception 'اللقاء منتهٍ' using errcode = 'check_violation';
  end if;
  if g.meeting_date > private.riyadh_today() then
    raise exception 'يُنهى اللقاء يومه أو بعده' using errcode = 'check_violation';
  end if;
  select count(*) into v_left from public.participants p
   where p.project_id = g.project_id and p.status = 'active'
     and not exists (select 1 from public.attendance a where a.meeting_id = p_meeting and a.participant_id = p.id);
  if v_left > 0 then
    raise exception 'بقي % بلا تسجيل حضور', v_left using errcode = 'check_violation';
  end if;
  update public.meetings set held_at = now(), held_by = private.effective_uid() where id = p_meeting;
  perform private.write_audit('meeting.finish', 'meetings', p_meeting::text,
    jsonb_build_object('date', g.meeting_date,
                       'present', (select count(*) from public.attendance where meeting_id = p_meeting and state <> 'absent'),
                       'absent', (select count(*) from public.attendance where meeting_id = p_meeting and state = 'absent')),
    null, g.section);
  perform private.meetings_check(g.project_id);
end $$;

create function public.reopen_meeting(p_meeting uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.meetings;
begin
  select * into g from public.meetings where id = p_meeting;
  if not found or g.held_at is null or not private.can_edit_project(g.project_id) then
    raise exception 'يعيد فتح اللقاء قائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'اكتب سبب إعادة الفتح' using errcode = 'check_violation';
  end if;
  update public.meetings set held_at = null, held_by = null where id = p_meeting;
  perform private.write_audit('meeting.reopen', 'meetings', p_meeting::text, jsonb_build_object('date', g.meeting_date), btrim(p_reason), g.section);
end $$;

-- =====================================================================
-- ملاحظات المشاركين
-- =====================================================================
create function public.add_participant_note(p_participant uuid, p_meeting uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.participants; v_id uuid;
begin
  select * into p from public.participants where id = p_participant and status <> 'review';
  if not found or not private.can_mark_participant(p.project_id, p.group_id) then
    raise exception 'يكتب الملاحظة مشرف المجموعة وقيادة المشروع' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_body, ''))) < 2 then
    raise exception 'اكتب الملاحظة' using errcode = 'check_violation';
  end if;
  if p_meeting is not null and not exists (select 1 from public.meetings where id = p_meeting and project_id = p.project_id) then
    raise exception 'اللقاء ليس من هذا المشروع' using errcode = 'check_violation';
  end if;
  insert into public.participant_notes (participant_id, project_id, meeting_id, body, created_by)
  values (p_participant, p.project_id, p_meeting, left(btrim(p_body), 500), private.effective_uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.delete_participant_note(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.participant_notes;
begin
  select * into n from public.participant_notes where id = p_id;
  if not found or not (n.created_by = private.effective_uid() or private.can_manage_participants(n.project_id)) then
    raise exception 'يحذف الملاحظة كاتبها أو قائد المشروع' using errcode = 'insufficient_privilege';
  end if;
  delete from public.participant_notes where id = p_id;
end $$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.attendance enable row level security;
alter table public.participant_notes enable row level security;

create policy attendance_read on public.attendance for select to authenticated
  using (private.can_view_all_participants(project_id)
         or private.is_group_supervisor((select p.group_id from public.participants p where p.id = participant_id)));
create policy participant_notes_read on public.participant_notes for select to authenticated
  using (private.can_manage_participants(project_id)
         or created_by = private.effective_uid()
         or private.is_group_supervisor((select p.group_id from public.participants p where p.id = participant_id)));

revoke all on public.attendance, public.participant_notes from anon;
grant select on public.attendance, public.participant_notes to authenticated;

grant execute on function private.riyadh_today() to authenticated;
grant execute on function private.can_mark_participant(uuid, uuid) to authenticated;
revoke execute on function private.meetings_check(uuid) from public, anon, authenticated;
revoke execute on function private.meeting_delete_guard() from public, anon, authenticated;

revoke execute on function public.mark_attendance(uuid, jsonb) from public, anon;
revoke execute on function public.finish_meeting(uuid) from public, anon;
revoke execute on function public.reopen_meeting(uuid, text) from public, anon;
revoke execute on function public.add_participant_note(uuid, uuid, text) from public, anon;
revoke execute on function public.delete_participant_note(uuid) from public, anon;
grant execute on function public.mark_attendance(uuid, jsonb) to authenticated;
grant execute on function public.finish_meeting(uuid) to authenticated;
grant execute on function public.reopen_meeting(uuid, text) to authenticated;
grant execute on function public.add_participant_note(uuid, uuid, text) to authenticated;
grant execute on function public.delete_participant_note(uuid) to authenticated;
