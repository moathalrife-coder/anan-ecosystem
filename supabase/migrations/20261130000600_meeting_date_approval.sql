-- تغيير تاريخ اللقاء بعد إرسال الجدول يحتاج اعتماداً (قائد المرحلة ثم مدير المشاريع).
-- يشمل نقل لقاء لتاريخ آخر، وإضافة لقاء، وحذف لقاء. الوقت والمكان والبرنامج تبقى مباشرة.
-- بلا استثناء حتى في الطوارئ (قرار معاذ 2026-11-30): كل تغيير تاريخ بطلب يُعتمد على مرحلتين.
-- التغييرات المسجّلة يدوياً في السجل لا تحتاج اعتماداً بعد الآن (اعتماد التاريخ صار من الجدول نفسه).

alter table public.project_changes add column meeting_id uuid references public.meetings (id) on delete set null;
create unique index project_changes_meeting_pending on public.project_changes (meeting_id) where status = 'pending' and meeting_id is not null;

-- رقم اللقاء في المشروع
create function private.meeting_no(m uuid) returns int
language sql stable security definer set search_path = '' as $$
  select x.n::int from (select id, row_number() over (order by meeting_date, start_min) n
                          from public.meetings where project_id = (select project_id from public.meetings where id = m)) x
   where x.id = m
$$;

-- هل أُرسل الجدول للفريق؟ بعدها يحتاج التاريخ اعتماداً
create function private.schedule_locked(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.sent_version > 0 from public.project_schedules s where s.project_id = pid), false)
     and exists (select 1 from public.projects p where p.id = pid and p.status = 'active')
$$;

-- =====================================================================
-- الجدول: التاريخ مقفل بعد الإرسال للجميع
-- =====================================================================
create or replace function public.save_meeting(p_project uuid, p_meeting uuid, p_date date, p_start int, p_end int,
                                    p_prep int, p_close int, p_place text, p_notify_logistics boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_id uuid; v_head uuid; v_place text := nullif(btrim(p_place), ''); v_old date;
        v_lock boolean;
begin
  pr := private.schedule_editor(p_project);
  if p_date is null then
    raise exception 'حدد تاريخ اللقاء' using errcode = 'check_violation';
  end if;
  v_lock := private.schedule_locked(p_project);
  if p_meeting is not null then
    select meeting_date into v_old from public.meetings where id = p_meeting and project_id = p_project;
  end if;
  if v_lock and (p_meeting is null or v_old is distinct from p_date) then
    raise exception 'الجدول أُرسل للفريق: تغيير التاريخ أو إضافة لقاء يحتاج اعتماداً. أرسله للاعتماد' using errcode = 'check_violation';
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

create or replace function public.delete_meeting(p_meeting uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meetings; pr public.projects;
begin
  select * into m from public.meetings where id = p_meeting;
  if not found then raise exception 'اللقاء غير موجود' using errcode = 'check_violation'; end if;
  pr := private.schedule_editor(m.project_id);
  if private.schedule_locked(m.project_id) then
    raise exception 'الجدول أُرسل للفريق: حذف لقاء يحتاج اعتماداً. أرسله للاعتماد' using errcode = 'check_violation';
  end if;
  delete from public.meetings where id = p_meeting;
  perform private.schedule_touched(m.project_id);
  perform private.write_audit('schedule.meeting_delete', 'meetings', p_meeting::text,
    jsonb_build_object('project', m.project_id, 'date', m.meeting_date), null, pr.section);
end $$;

-- =====================================================================
-- طلب تغيير التاريخ (نقل، أو إضافة، أو حذف)
-- =====================================================================
create function public.request_meeting_change(p_project uuid, p_meeting uuid, p_action text, p_date date,
                                              p_start int, p_end int, p_prep int, p_close int, p_place text, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pr public.projects; m public.meetings; c public.project_changes; v_title text; v_before text; v_after text; v_no int;
begin
  pr := private.schedule_editor(p_project);
  if pr.status <> 'active' then raise exception 'المشروع ليس جارياً' using errcode = 'check_violation'; end if;
  if p_action not in ('move', 'add', 'delete') then raise exception 'طلب غير معروف' using errcode = 'check_violation'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'اكتب سبب التغيير' using errcode = 'check_violation'; end if;
  if p_action <> 'add' then
    select * into m from public.meetings where id = p_meeting and project_id = p_project;
    if not found then raise exception 'اللقاء غير موجود' using errcode = 'check_violation'; end if;
    if exists (select 1 from public.project_changes where meeting_id = p_meeting and status = 'pending') then
      raise exception 'يوجد طلب لهذا اللقاء بانتظار الاعتماد' using errcode = 'check_violation';
    end if;
    v_no := private.meeting_no(p_meeting);
  end if;
  if p_action <> 'delete' then
    if p_date is null then raise exception 'حدد تاريخ اللقاء' using errcode = 'check_violation'; end if;
    if p_start is null or p_end is null or p_end <= p_start then raise exception 'وقت اللقاء غير صالح' using errcode = 'check_violation'; end if;
  end if;
  if p_action = 'move' and p_date = m.meeting_date then
    raise exception 'التاريخ لم يتغير؛ احفظ التعديل مباشرة' using errcode = 'check_violation';
  end if;
  v_title := case p_action when 'move' then 'تاريخ اللقاء ' || v_no when 'add' then 'إضافة لقاء' else 'حذف اللقاء ' || v_no end;
  v_before := case when p_action <> 'add' then to_char(m.meeting_date, 'YYYY/MM/DD') end;
  v_after := case when p_action = 'delete' then 'يُلغى اللقاء' else to_char(p_date, 'YYYY/MM/DD') end;

  insert into public.project_changes (project_id, kind, title, before_text, after_text, reason, affected, status, step, payload,
                                      meeting_id, requested_by)
  values (p_project, 'date', v_title, v_before, v_after, left(btrim(p_reason), 500), '{team,parents}', 'pending',
          private.change_first_step(p_project),
          jsonb_build_object('action', p_action, 'date', p_date, 'start', p_start, 'end', p_end, 'prep', coalesce(p_prep, 0),
                             'close', coalesce(p_close, 0), 'place', nullif(btrim(coalesce(p_place, '')), '')),
          case when p_action = 'add' then null else p_meeting end, private.effective_uid())
  returning * into c;
  perform private.notify_change_approvers(c);
  perform private.write_audit('change.meeting_request', 'project_changes', c.id::text,
    jsonb_build_object('project', pr.name, 'action', p_action, 'meeting', p_meeting, 'date', p_date), c.reason, pr.section);
  return c.id;
end $$;

-- تطبيق طلب التاريخ بعد اعتماده
create function private.apply_meeting_change(c public.project_changes) returns void
language plpgsql security definer set search_path = '' as $$
declare p jsonb := c.payload; v_n int;
begin
  if p ->> 'action' = 'add' then
    insert into public.meetings (project_id, meeting_date, start_min, end_min, prep_min, close_min, place)
    values (c.project_id, (p ->> 'date')::date, (p ->> 'start')::int, (p ->> 'end')::int, (p ->> 'prep')::int,
            (p ->> 'close')::int, p ->> 'place');
  elsif c.meeting_id is null then
    raise exception 'اللقاء لم يعد موجوداً' using errcode = 'check_violation';
  elsif p ->> 'action' = 'move' then
    update public.meetings set meeting_date = (p ->> 'date')::date, start_min = (p ->> 'start')::int, end_min = (p ->> 'end')::int,
           prep_min = (p ->> 'prep')::int, close_min = (p ->> 'close')::int, place = p ->> 'place'
     where id = c.meeting_id;
  else
    if exists (select 1 from public.meetings where id = c.meeting_id and held_at is not null)
       or exists (select 1 from public.attendance where meeting_id = c.meeting_id) then
      raise exception 'سُجل حضور في هذا اللقاء؛ لا يُحذف' using errcode = 'check_violation';
    end if;
    delete from public.meetings where id = c.meeting_id;
  end if;
  perform private.schedule_touched(c.project_id);
end $$;

-- =====================================================================
-- القرار: يطبّق طلب التاريخ بعد الاعتماد النهائي
-- =====================================================================
create or replace function public.decide_change(p_id uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.project_changes; pr public.projects; v_n int;
begin
  select * into c from public.project_changes where id = p_id for update;
  if not found then raise exception 'التغيير غير موجود' using errcode = 'check_violation'; end if;
  if c.status <> 'pending' then raise exception 'التغيير ليس بانتظار القرار' using errcode = 'check_violation'; end if;
  if not private.can_decide_change(c) then
    raise exception 'يعتمد التغيير قائد المرحلة ثم مدير المشاريع، ولا يعتمد أحد طلبه' using errcode = 'insufficient_privilege';
  end if;
  if not coalesce(p_approve, false) and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'اكتب سبب الرفض' using errcode = 'check_violation';
  end if;
  select * into pr from public.projects where id = c.project_id;
  if p_approve and c.step = 'stage' and private.rule('change_approval', pr.id) = 'stage_then_pm'
     and not private.has_role_in('project_manager', pr.section, null)
     and not exists (select 1 from public.user_roles ur where ur.user_id = c.requested_by and ur.role = 'project_manager'
                      and (ur.section is null or ur.section = pr.section)) then
    update public.project_changes set step = 'pm', stage_by = private.effective_uid(), stage_at = now(),
           decision_note = nullif(left(btrim(coalesce(p_note, '')), 500), '')
     where id = p_id returning * into c;
    perform private.notify_change_approvers(c);
    perform private.write_audit('change.stage_approve', 'project_changes', p_id::text,
      jsonb_build_object('project', pr.name, 'kind', c.kind, 'title', c.title), c.decision_note, pr.section);
    return;
  end if;
  if p_approve and (c.kind = 'card' or c.payload ? 'action') and pr.status <> 'active' then
    raise exception 'المشروع ليس جارياً' using errcode = 'check_violation';
  end if;
  if p_approve and c.kind = 'card' then
    v_n := private.apply_card_change(c);
  elsif p_approve and c.kind = 'date' and c.payload ? 'action' then
    perform private.apply_meeting_change(c);
  end if;
  update public.project_changes
     set status = case when p_approve then 'approved' else 'rejected' end, version = v_n,
         decided_by = private.effective_uid(), decided_at = now(),
         decision_note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 500), ''), decision_note)
   where id = p_id returning * into c;
  if p_approve then
    perform private.notify_affected(c, 'اعتُمد تغيير في ' || pr.name);
  else
    perform private.notify(c.requested_by, 'change.rejected', 'رُفض التغيير: ' || pr.name, c.title || ' · ' || c.decision_note,
                           '/projects/' || pr.id || '/changes?c=' || c.id)
     where c.requested_by is distinct from private.effective_uid();
  end if;
  perform private.write_audit(case when p_approve then 'change.approve' else 'change.reject' end, 'project_changes', p_id::text,
    jsonb_build_object('project', pr.name, 'kind', c.kind, 'title', c.title, 'version', v_n), c.decision_note, pr.section);
end $$;

-- =====================================================================
-- التسجيل اليدوي في السجل صار توثيقاً مباشراً (اعتماد التاريخ من الجدول)
-- =====================================================================
create or replace function public.record_change(p_project uuid, p_kind text, p_title text, p_before text, p_after text,
                                     p_reason text, p_affected text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; c public.project_changes;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'يسجّل التغيير قائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if pr.status <> 'active' then
    raise exception 'السجل للمشاريع الجارية' using errcode = 'check_violation';
  end if;
  if p_kind is null or p_kind not in ('date', 'team', 'place', 'count', 'program', 'other') then
    raise exception 'اختر نوع التغيير' using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_title, ''))) < 2 then raise exception 'اكتب ما الذي تغيّر' using errcode = 'check_violation'; end if;
  if length(btrim(coalesce(p_after, ''))) < 1 then raise exception 'اكتب ما صار بعد التغيير' using errcode = 'check_violation'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'اكتب السبب' using errcode = 'check_violation'; end if;
  insert into public.project_changes (project_id, kind, title, before_text, after_text, reason, affected, status, requested_by)
  values (p_project, p_kind, left(btrim(p_title), 120), nullif(left(btrim(coalesce(p_before, '')), 1000), ''),
          left(btrim(p_after), 1000), left(btrim(p_reason), 500), private.check_affected(p_affected),
          'recorded', private.effective_uid())
  returning * into c;
  perform private.notify_affected(c, 'تغيير في ' || pr.name);
  perform private.write_audit('change.record', 'project_changes', c.id::text,
    jsonb_build_object('project', pr.name, 'kind', p_kind, 'title', c.title, 'status', c.status), c.reason, pr.section);
  return c.id;
end $$;

revoke execute on function private.meeting_no(uuid) from public, anon;
revoke execute on function private.schedule_locked(uuid) from public, anon;
revoke execute on function private.apply_meeting_change(public.project_changes) from public, anon, authenticated;
revoke execute on function public.request_meeting_change(uuid, uuid, text, date, int, int, int, int, text, text) from public, anon;
grant execute on function public.request_meeting_change(uuid, uuid, text, date, int, int, int, int, text, text) to authenticated;
