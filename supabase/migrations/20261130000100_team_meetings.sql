-- =====================================================================
-- المرحلة 7 (أ): اجتماعات الفريق ومحاضرها، والقرارات (تتحول لمهام) والتوصيات
-- (جدول meetings الموجود هو لقاءات البرنامج مع المشاركين؛ هذه اجتماعات الفريق)
-- =====================================================================

create table public.team_meetings (
  id                  uuid primary key default gen_random_uuid(),
  project_id          uuid not null references public.projects (id) on delete cascade,
  section             public.section not null,
  title               text not null check (length(btrim(title)) between 3 and 150),
  kind                text not null check (kind in ('prep', 'committee', 'review', 'urgent')),
  committee           public.committee,
  program_meeting_id  uuid references public.meetings (id) on delete set null,
  starts_at           timestamptz not null,
  duration_min        int not null default 60 check (duration_min between 15 and 480),
  remote              boolean not null default false,
  place               text check (place is null or length(place) <= 300),
  agenda              jsonb not null default '[]'::jsonb check (jsonb_typeof(agenda) = 'array'),
  notes               text check (notes is null or length(notes) <= 5000),
  status              text not null default 'scheduled' check (status in ('scheduled', 'closed', 'cancelled')),
  closed_at           timestamptz,
  closed_by           uuid references public.profiles (id),
  created_by          uuid references public.profiles (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check ((kind = 'committee') = (committee is not null)),
  check (kind = 'review' or program_meeting_id is null)
);
create index team_meetings_project_idx on public.team_meetings (project_id, starts_at);
create trigger team_meetings_section before insert or update on public.team_meetings
  for each row execute function private.team_member_section();
create trigger team_meetings_touch before update on public.team_meetings
  for each row execute function private.touch_updated_at();

create table public.meeting_invitees (
  meeting_id  uuid not null references public.team_meetings (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  section     public.section not null,
  user_id     uuid not null references public.profiles (id),
  attendance  text check (attendance in ('present', 'excused', 'absent')),
  primary key (meeting_id, user_id)
);
create index meeting_invitees_user_idx on public.meeting_invitees (user_id);
create trigger meeting_invitees_section before insert or update on public.meeting_invitees
  for each row execute function private.team_member_section();

-- القرارات (كل قرار مهمة) والتوصيات (تُنقل للمعرفة)
create table public.meeting_items (
  id          uuid primary key default gen_random_uuid(),
  meeting_id  uuid not null references public.team_meetings (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  section     public.section not null,
  kind        text not null check (kind in ('decision', 'recommendation')),
  body        text not null check (length(btrim(body)) between 3 and 500),
  task_id     uuid references public.tasks (id) on delete set null,
  category    text check (category is null or length(category) <= 60),
  to_knowledge boolean not null default true,
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  check (kind = 'decision' or task_id is null)
);
create index meeting_items_meeting_idx on public.meeting_items (meeting_id, created_at);
create index meeting_items_project_idx on public.meeting_items (project_id, kind);
create trigger meeting_items_section before insert or update on public.meeting_items
  for each row execute function private.team_member_section();

-- من يدير الاجتماع: قائد المشروع ومن فوقه، ومسؤول اللجنة لاجتماع لجنته
create function private.can_manage_meeting(pid uuid, c public.committee) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_manage_tasks(pid, c)
$$;

create function private.meeting_open(p_id uuid) returns public.team_meetings
language plpgsql stable security definer set search_path = '' as $$
declare m public.team_meetings;
begin
  select * into m from public.team_meetings where id = p_id;
  if not found or not private.can_manage_meeting(m.project_id, m.committee) then
    raise exception 'يدير الاجتماع قائد المشروع ومن فوقه، ومسؤول اللجنة لاجتماع لجنته' using errcode = 'insufficient_privilege';
  end if;
  if m.status <> 'scheduled' then
    raise exception 'المحضر مغلق' using errcode = 'check_violation';
  end if;
  return m;
end $$;

-- «محاضر ما بعد اللقاءات مغلقة»: لكل لقاء منفذ محضر تقييم مغلق، ولا محضر سابق ناقص
create function private.minutes_check(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.meetings g where g.project_id = pid)
     and not exists (select 1 from public.meetings g where g.project_id = pid
                        and not exists (select 1 from public.team_meetings t
                                         where t.program_meeting_id = g.id and t.kind = 'review' and t.status = 'closed'))
     and not exists (select 1 from public.team_meetings t where t.project_id = pid and t.status = 'scheduled' and t.starts_at < now()) then
    perform private.fire_event(pid, 'minutes.all_closed');
  end if;
end $$;

create function private.meeting_validate(pid uuid, p_title text, p_kind text, p_committee public.committee, p_program uuid,
                                         p_agenda jsonb, p_invitees uuid[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if length(btrim(coalesce(p_title, ''))) < 3 then
    raise exception 'اكتب عنوان الاجتماع' using errcode = 'check_violation';
  end if;
  if p_kind not in ('prep', 'committee', 'review', 'urgent') then
    raise exception 'اختر نوع الاجتماع' using errcode = 'check_violation';
  end if;
  if (p_kind = 'committee') <> (p_committee is not null) then
    raise exception 'اجتماع اللجنة يحتاج اللجنة' using errcode = 'check_violation';
  end if;
  if p_program is not null and (p_kind <> 'review' or not exists (select 1 from public.meetings g where g.id = p_program and g.project_id = pid)) then
    raise exception 'اللقاء ليس من هذا المشروع' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_agenda) <> 'array' or jsonb_array_length(p_agenda) > 20
     or exists (select 1 from jsonb_array_elements(p_agenda) a where jsonb_typeof(a) <> 'string' or length(a #>> '{}') > 200) then
    raise exception 'بنود الاجتماع غير صالحة' using errcode = 'check_violation';
  end if;
  if coalesce(cardinality(p_invitees), 0) = 0 then
    raise exception 'اختر المدعوين' using errcode = 'check_violation';
  end if;
  if cardinality(p_invitees) > 80 or exists (select 1 from unnest(p_invitees) u(id) where not private.can_be_assigned(pid, u.id)) then
    raise exception 'المدعوون من فريق المشروع وقيادته' using errcode = 'check_violation';
  end if;
end $$;

create function public.save_team_meeting(p_id uuid, p_project uuid, p_title text, p_kind text, p_committee public.committee,
                                         p_program uuid, p_starts timestamptz, p_duration int, p_remote boolean, p_place text,
                                         p_agenda jsonb, p_invitees uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.team_meetings; pr public.projects; v_id uuid; v_new uuid[]; u uuid;
begin
  if p_id is not null then
    m := private.meeting_open(p_id);
    p_project := m.project_id;
  elsif not private.can_manage_meeting(p_project, p_committee) then
    raise exception 'يدير الاجتماع قائد المشروع ومن فوقه، ومسؤول اللجنة لاجتماع لجنته' using errcode = 'insufficient_privilege';
  end if;
  select * into pr from public.projects where id = p_project;
  if pr.status <> 'active' then
    raise exception 'المشروع ليس قائماً' using errcode = 'check_violation';
  end if;
  select array_agg(distinct x) into p_invitees from unnest(p_invitees) x where x is not null;
  perform private.meeting_validate(p_project, p_title, p_kind, p_committee, p_program, coalesce(p_agenda, '[]'::jsonb), p_invitees);
  if p_starts is null then
    raise exception 'حدد موعد الاجتماع' using errcode = 'check_violation';
  end if;

  if p_id is null then
    insert into public.team_meetings (project_id, title, kind, committee, program_meeting_id, starts_at, duration_min, remote, place, agenda, created_by)
    values (p_project, btrim(p_title), p_kind, p_committee, p_program, p_starts, coalesce(p_duration, 60), coalesce(p_remote, false),
            nullif(btrim(p_place), ''), coalesce(p_agenda, '[]'::jsonb), private.effective_uid())
    returning id into v_id;
    v_new := p_invitees;
  else
    v_id := p_id;
    if p_kind = 'committee' and m.committee is distinct from p_committee and not private.can_manage_meeting(p_project, p_committee) then
      raise exception 'لا تملك اجتماعات هذه اللجنة' using errcode = 'insufficient_privilege';
    end if;
    update public.team_meetings set title = btrim(p_title), kind = p_kind, committee = p_committee, program_meeting_id = p_program,
           starts_at = p_starts, duration_min = coalesce(p_duration, 60), remote = coalesce(p_remote, false),
           place = nullif(btrim(p_place), ''), agenda = coalesce(p_agenda, '[]'::jsonb)
     where id = v_id;
    delete from public.meeting_invitees where meeting_id = v_id and user_id <> all (p_invitees);
    select array_agg(x) into v_new from unnest(p_invitees) x
     where not exists (select 1 from public.meeting_invitees i where i.meeting_id = v_id and i.user_id = x);
  end if;
  insert into public.meeting_invitees (meeting_id, project_id, user_id)
  select v_id, p_project, x from unnest(coalesce(v_new, '{}')) x;
  foreach u in array coalesce(v_new, '{}') loop
    if u <> private.effective_uid() then
      perform private.notify(u, 'meeting.invite', 'دعوة لاجتماع: ' || btrim(p_title),
        pr.name || ' · ' || to_char(p_starts at time zone 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI'),
        '/projects/' || p_project || '/meetings?m=' || v_id);
    end if;
  end loop;
  return v_id;
end $$;

create function public.cancel_team_meeting(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.team_meetings; r record;
begin
  m := private.meeting_open(p_id);
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'اكتب سبب الإلغاء' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.meeting_items where meeting_id = p_id) then
    raise exception 'في الاجتماع قرارات مسجلة؛ أغلق المحضر بدل الإلغاء' using errcode = 'check_violation';
  end if;
  update public.team_meetings set status = 'cancelled' where id = p_id;
  for r in select user_id from public.meeting_invitees where meeting_id = p_id and user_id <> private.effective_uid() loop
    perform private.notify(r.user_id, 'meeting.cancel', 'أُلغي اجتماع: ' || m.title, btrim(p_reason), '/projects/' || m.project_id || '/meetings');
  end loop;
  perform private.write_audit('meeting.cancel', 'team_meetings', p_id::text, jsonb_build_object('title', m.title), btrim(p_reason));
  perform private.minutes_check(m.project_id);
end $$;

-- قرار (يُنشئ مهمة للمسؤول) أو توصية
create function public.add_meeting_item(p_meeting uuid, p_kind text, p_body text, p_owner uuid, p_due date,
                                        p_outputs jsonb, p_action text, p_category text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.team_meetings; v_task uuid; v_id uuid;
begin
  m := private.meeting_open(p_meeting);
  if length(btrim(coalesce(p_body, ''))) < 3 then
    raise exception 'اكتب نص القرار' using errcode = 'check_violation';
  end if;
  if p_kind = 'decision' then
    if p_owner is null then raise exception 'اختر المسؤول عن القرار' using errcode = 'check_violation'; end if;
    if p_due is null then raise exception 'حدد موعد التنفيذ' using errcode = 'check_violation'; end if;
    v_task := public.create_task(m.project_id, left(btrim(p_body), 200), 'قرار من «' || m.title || '»', m.committee,
                                 p_owner, p_due, coalesce(p_outputs, '[{"type":"text"}]'::jsonb), p_action, false);
  elsif p_kind <> 'recommendation' then
    raise exception 'نوع غير معروف' using errcode = 'check_violation';
  end if;
  insert into public.meeting_items (meeting_id, project_id, kind, body, task_id, category, created_by)
  values (p_meeting, m.project_id, p_kind, btrim(p_body), v_task, case when p_kind = 'recommendation' then nullif(btrim(p_category), '') end,
          private.effective_uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.remove_meeting_item(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.meeting_items;
begin
  select * into i from public.meeting_items where id = p_item;
  if not found then raise exception 'غير موجود' using errcode = 'check_violation'; end if;
  perform private.meeting_open(i.meeting_id);
  if i.task_id is not null then
    if exists (select 1 from public.tasks t where t.id = i.task_id and t.status in ('review', 'done')) then
      raise exception 'المهمة سُلّمت؛ ألغِ القرار من صفحة القرارات' using errcode = 'check_violation';
    end if;
    update public.tasks set status = 'cancelled' where id = i.task_id;
  end if;
  delete from public.meeting_items where id = p_item;
end $$;

-- متابعة القرار: تم التنفيذ، تأجيل، إلغاء (المهمة تتبعه)
create function public.decision_action(p_item uuid, p_action text, p_due date, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.meeting_items; t public.tasks;
begin
  select * into i from public.meeting_items where id = p_item and kind = 'decision';
  if not found then raise exception 'القرار غير موجود' using errcode = 'check_violation'; end if;
  select * into t from public.tasks where id = i.task_id for update;
  if t.id is null or not private.can_manage_tasks(t.project_id, t.committee) then
    raise exception 'يتابع القرارات قائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if t.status in ('done', 'cancelled') then
    raise exception 'القرار منتهٍ' using errcode = 'check_violation';
  end if;
  if p_action = 'done' then
    update public.tasks set status = 'done', done_at = now(), done_by = private.effective_uid() where id = t.id;
  elsif p_action = 'postpone' then
    if p_due is null or p_due < current_date then raise exception 'اختر موعداً جديداً' using errcode = 'check_violation'; end if;
    update public.tasks set due_on = p_due where id = t.id;
    perform private.notify(t.assignee_id, 'task.due', 'تأجل موعد: ' || t.title, to_char(p_due, 'YYYY-MM-DD'), '/projects/' || t.project_id || '/tasks?t=' || t.id);
  elsif p_action = 'cancel' then
    if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'اكتب سبب الإلغاء' using errcode = 'check_violation'; end if;
    update public.tasks set status = 'cancelled' where id = t.id;
    perform private.notify(t.assignee_id, 'task.cancel', 'أُلغي قرار: ' || t.title, btrim(p_note), '/projects/' || t.project_id || '/tasks');
  else
    raise exception 'إجراء غير معروف' using errcode = 'check_violation';
  end if;
  perform private.write_audit('decision.' || p_action, 'meeting_items', p_item::text,
    jsonb_build_object('task', t.id, 'due', p_due), nullif(btrim(p_note), ''), t.section);
end $$;

create function public.set_recommendation(p_item uuid, p_category text, p_to_knowledge boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.meeting_items; m public.team_meetings;
begin
  select * into i from public.meeting_items where id = p_item and kind = 'recommendation';
  if not found then raise exception 'التوصية غير موجودة' using errcode = 'check_violation'; end if;
  select * into m from public.team_meetings where id = i.meeting_id;
  if not private.can_manage_meeting(m.project_id, m.committee) then
    raise exception 'يصنف التوصيات من يدير الاجتماع' using errcode = 'insufficient_privilege';
  end if;
  update public.meeting_items set category = nullif(btrim(p_category), ''), to_knowledge = coalesce(p_to_knowledge, true) where id = p_item;
end $$;

-- إغلاق المحضر: الحضور والملخص
create function public.close_minutes(p_meeting uuid, p_notes text, p_attendance jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.team_meetings; x record;
begin
  m := private.meeting_open(p_meeting);
  if m.starts_at > now() + interval '1 hour' then
    raise exception 'يُغلق المحضر بعد انعقاد الاجتماع' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_attendance) <> 'object' then
    raise exception 'سجل الحضور' using errcode = 'check_violation';
  end if;
  for x in select key, value #>> '{}' v from jsonb_each(p_attendance) loop
    if x.v not in ('present', 'excused', 'absent') then
      raise exception 'حالة حضور غير صالحة' using errcode = 'check_violation';
    end if;
    update public.meeting_invitees set attendance = x.v where meeting_id = p_meeting and user_id = private.try_uuid(x.key);
  end loop;
  if exists (select 1 from public.meeting_invitees where meeting_id = p_meeting and attendance is null) then
    raise exception 'سجل حضور كل المدعوين' using errcode = 'check_violation';
  end if;
  update public.team_meetings set status = 'closed', notes = nullif(btrim(p_notes), ''), closed_at = now(), closed_by = private.effective_uid()
   where id = p_meeting;
  perform private.complete_action(m.project_id, 'minutes.close');
  perform private.write_audit('minutes.close', 'team_meetings', p_meeting::text, jsonb_build_object('title', m.title), null, m.section);
  perform private.minutes_check(m.project_id);
end $$;

-- إعادة فتح المحضر (لقائد المشروع ومن فوقه) بسبب
create function public.reopen_minutes(p_meeting uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.team_meetings;
begin
  select * into m from public.team_meetings where id = p_meeting;
  if not found or m.status <> 'closed' or not private.can_edit_project(m.project_id) then
    raise exception 'يعيد فتح المحضر قائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'اكتب سبب إعادة الفتح' using errcode = 'check_violation';
  end if;
  update public.team_meetings set status = 'scheduled', closed_at = null, closed_by = null where id = p_meeting;
  perform private.write_audit('minutes.reopen', 'team_meetings', p_meeting::text, jsonb_build_object('title', m.title), btrim(p_reason), m.section);
end $$;

-- ---------------------------------------------------------------- الصلاحيات
alter table public.team_meetings enable row level security;
alter table public.meeting_invitees enable row level security;
alter table public.meeting_items enable row level security;
create policy team_meetings_read on public.team_meetings for select to authenticated
  using (private.can_view_project(project_id));
create policy meeting_invitees_read on public.meeting_invitees for select to authenticated
  using (private.can_view_project(project_id));
create policy meeting_items_read on public.meeting_items for select to authenticated
  using (private.can_view_project(project_id));
grant select on public.team_meetings, public.meeting_invitees, public.meeting_items to authenticated;

grant execute on function private.can_manage_meeting(uuid, public.committee) to authenticated;
revoke execute on function private.meeting_open(uuid) from public, anon, authenticated;
revoke execute on function private.minutes_check(uuid) from public, anon, authenticated;
revoke execute on function private.meeting_validate(uuid, text, text, public.committee, uuid, jsonb, uuid[]) from public, anon, authenticated;

revoke execute on function public.save_team_meeting(uuid, uuid, text, text, public.committee, uuid, timestamptz, int, boolean, text, jsonb, uuid[]) from public, anon;
revoke execute on function public.cancel_team_meeting(uuid, text) from public, anon;
revoke execute on function public.add_meeting_item(uuid, text, text, uuid, date, jsonb, text, text) from public, anon;
revoke execute on function public.remove_meeting_item(uuid) from public, anon;
revoke execute on function public.decision_action(uuid, text, date, text) from public, anon;
revoke execute on function public.set_recommendation(uuid, text, boolean) from public, anon;
revoke execute on function public.close_minutes(uuid, text, jsonb) from public, anon;
revoke execute on function public.reopen_minutes(uuid, text) from public, anon;
grant execute on function public.save_team_meeting(uuid, uuid, text, text, public.committee, uuid, timestamptz, int, boolean, text, jsonb, uuid[]) to authenticated;
grant execute on function public.cancel_team_meeting(uuid, text) to authenticated;
grant execute on function public.add_meeting_item(uuid, text, text, uuid, date, jsonb, text, text) to authenticated;
grant execute on function public.remove_meeting_item(uuid) to authenticated;
grant execute on function public.decision_action(uuid, text, date, text) to authenticated;
grant execute on function public.set_recommendation(uuid, text, boolean) to authenticated;
grant execute on function public.close_minutes(uuid, text, jsonb) to authenticated;
grant execute on function public.reopen_minutes(uuid, text) to authenticated;
