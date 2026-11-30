-- =====================================================================
-- منظومة عنان — المرحلة 8 (ب): قائمة الإغلاق، وطلب الإغلاق واعتماده، وقفل المشروع
-- يطلب قائد المشروع الإغلاق في المرحلة 6، ويعتمده من يعتمد الانتقال بين المراحل.
-- المال المعلّق يمنع الإغلاق بلا استثناء. بعد الإغلاق لا يتغير شيء في المشروع،
-- ويعيد فتحه مدير المشاريع وحده بسبب مكتوب.
-- =====================================================================

alter table public.projects
  add column closed_at timestamptz,
  add column closed_by uuid references public.profiles (id);

create table public.project_closures (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete cascade,
  section        public.section not null,
  kind           text not null default 'close' check (kind in ('close', 'reopen')),
  requested_by   uuid references public.profiles (id),
  note           text check (note is null or length(note) <= 1000),
  -- [{requirement_id, title, reason}]
  exceptions     jsonb not null default '[]'::jsonb check (jsonb_typeof(exceptions) = 'array'),
  tasks_closed   int,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'returned', 'cancelled')),
  decided_by     uuid references public.profiles (id),
  decided_at     timestamptz,
  decision_note  text check (decision_note is null or length(decision_note) <= 1000),
  created_at     timestamptz not null default now()
);
create unique index project_closures_one_pending on public.project_closures (project_id) where status = 'pending';
create index project_closures_project_idx on public.project_closures (project_id, created_at);
create trigger project_closures_section before insert or update on public.project_closures
  for each row execute function private.team_member_section();

-- ---------------------------------------------------------------------
-- القفل: حماية واحدة على كل جداول المشروع
-- ---------------------------------------------------------------------
create function private.project_is_locked(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects where id = pid and status in ('closed', 'archived'))
$$;

create function private.project_lock_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if tg_op = 'DELETE' then pid := old.project_id; else pid := new.project_id; end if;
  if pid is not null and private.project_is_locked(pid) then
    raise exception 'المشروع مغلق؛ للقراءة فقط' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and old.project_id is distinct from new.project_id
     and old.project_id is not null and private.project_is_locked(old.project_id) then
    raise exception 'المشروع مغلق؛ للقراءة فقط' using errcode = 'check_violation';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- المشروع نفسه: لا يتغير وهو مغلق إلا بتغيير حالته (إعادة الفتح أو الأرشفة)
create function private.project_row_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status in ('closed', 'archived') and new.status = old.status then
    raise exception 'المشروع مغلق؛ للقراءة فقط' using errcode = 'check_violation';
  end if;
  -- الإغلاق وإعادة الفتح عبر دوالهما فقط (بالقرار والسبب)
  if current_user in ('authenticated', 'anon')
     and ((new.status is distinct from old.status and (old.status in ('closed', 'archived') or new.status in ('closed', 'archived')))
          or new.closed_at is distinct from old.closed_at or new.closed_by is distinct from old.closed_by) then
    raise exception 'الإغلاق وإعادة الفتح عبر الاعتماد فقط' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger projects_lock before update on public.projects
  for each row execute function private.project_row_guard();

do $$
declare t text;
begin
  foreach t in array array[
    'team_members', 'proposals', 'project_requirements', 'phase_transitions', 'tasks', 'task_deliveries',
    'project_schedules', 'meetings', 'program_segments', 'committee_plan_parts', 'committee_plan_items',
    'library_ratings', 'site_checks', 'tournament_matches', 'needs', 'design_requests', 'design_events',
    'project_budgets', 'budget_lines', 'invoices', 'custody_transfers', 'custody_settlements', 'budget_moves',
    'project_groups', 'participants', 'participant_health', 'marketing_files', 'project_documents',
    'team_meetings', 'meeting_invitees', 'meeting_items', 'attendance', 'participant_notes', 'media_items',
    'project_changes', 'project_card_versions', 'project_evaluations', 'project_team_ratings',
    'feedback_forms', 'feedback_responses', 'project_reports', 'project_closures'
  ] loop
    execute format('create trigger %I before insert or update or delete on public.%I
                    for each row execute function private.project_lock_guard()', t || '_lock', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- قائمة الإغلاق: ما يمنع الإغلاق وما يُنبَّه عليه
-- ---------------------------------------------------------------------
create function private.close_blockers(pid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'invoices', (select count(*) from public.invoices where project_id = pid and status in ('pending', 'returned')),
    'reimburse', (select count(*) from public.invoices
                   where project_id = pid and status = 'approved' and pay_method = 'personal' and reimbursed_at is null),
    'custody', (select count(*) from (
                  select distinct t.to_id h from public.custody_transfers t
                   where t.project_id = pid and t.status in ('pending', 'received')) a
                 where private.custody_balance(a.h, pid) <> 0)
             + (select count(*) from public.custody_transfers t
                 where t.status = 'pending' and (t.project_id = pid or t.from_project = pid)),
    'moves', (select count(*) from public.budget_moves where project_id = pid and status = 'pending'),
    'changes', (select count(*) from public.project_changes where project_id = pid and status = 'pending'),
    'tasks', (select count(*) from public.tasks where project_id = pid and status in ('open', 'review', 'returned')),
    'needs', (select count(*) from public.needs where project_id = pid and status in ('new', 'reserved', 'to_buy', 'bought', 'lend')),
    'feedback', (select count(*) from public.feedback_forms where project_id = pid and open)
  )
$$;

create function private.close_hard_count(b jsonb) returns int
language sql immutable set search_path = '' as $$
  select (b ->> 'invoices')::int + (b ->> 'reimburse')::int + (b ->> 'custody')::int + (b ->> 'moves')::int + (b ->> 'changes')::int
$$;

create function public.project_close_state(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_view_project(p_project) then
    raise exception 'لا صلاحية' using errcode = 'insufficient_privilege';
  end if;
  return private.close_blockers(p_project);
end $$;

-- ---------------------------------------------------------------------
-- طلب الإغلاق
-- ---------------------------------------------------------------------
create function public.request_project_close(p_project uuid, p_note text, p_exceptions jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; b jsonb; v_ex jsonb; v_missing int; v_id uuid;
begin
  select * into pr from public.projects where id = p_project for update;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'طلب الإغلاق لقائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if pr.status <> 'active' then
    raise exception 'المشروع ليس جارياً' using errcode = 'check_violation';
  end if;
  if pr.current_phase < 6 then
    raise exception 'الإغلاق من مرحلة الإغلاق والتقييم' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.project_closures where project_id = p_project and status = 'pending') then
    raise exception 'يوجد طلب إغلاق بانتظار القرار' using errcode = 'check_violation';
  end if;
  b := private.close_blockers(p_project);
  if private.close_hard_count(b) > 0 then
    raise exception 'سوِّ المال والطلبات المعلّقة قبل الإغلاق' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(coalesce(p_exceptions, '[]'::jsonb)) <> 'array' then
    raise exception 'صيغة الاستثناءات غير صحيحة' using errcode = 'check_violation';
  end if;

  -- لا عهدة مفتوحة: يكتمل متطلب «العهد مسوّاة» ولو لم تُصرف عهدة للمشروع
  perform private.fire_event(p_project, 'custody.settled');

  select coalesce(jsonb_agg(jsonb_build_object('requirement_id', r.id, 'title', r.title, 'reason', left(btrim(x ->> 'reason'), 300))), '[]'::jsonb)
    into v_ex
    from jsonb_array_elements(coalesce(p_exceptions, '[]'::jsonb)) x
    join public.project_requirements r on r.id = (x ->> 'requirement_id')::uuid
   where r.project_id = p_project and r.phase = 6 and r.done_at is null
     and length(btrim(coalesce(x ->> 'reason', ''))) >= 3;

  select count(*) into v_missing from public.project_requirements r
   where r.project_id = p_project and r.phase = 6 and r.done_at is null
     and not exists (select 1 from jsonb_array_elements(v_ex) e where (e ->> 'requirement_id')::uuid = r.id);
  if v_missing > 0 then
    raise exception 'أكمل المتطلبات الناقصة أو اطلب استثناءً لكل منها بسبب' using errcode = 'check_violation';
  end if;

  insert into public.project_closures (project_id, kind, requested_by, note, exceptions)
  values (p_project, 'close', private.effective_uid(), nullif(left(btrim(coalesce(p_note, '')), 1000), ''), v_ex)
  returning id into v_id;

  perform private.write_audit('project.close_request', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'exceptions', jsonb_array_length(v_ex)), null, pr.section);
  perform private.notify_role(case when private.rule('phase_advance', p_project) = 'project_manager' then 'project_manager'::public.app_role else 'stage_leader'::public.app_role end,
    pr.section, case when private.rule('phase_advance', p_project) = 'project_manager' then null else pr.stage_level end, 'project.close_request',
    'طلب إغلاق مشروع بانتظار قرارك: ' || pr.name, null, '/projects/' || p_project || '/closing?s=close');
  return v_id;
end $$;

create function public.cancel_project_close(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'لا صلاحية' using errcode = 'insufficient_privilege';
  end if;
  update public.project_closures set status = 'cancelled', decided_by = private.effective_uid(), decided_at = now()
   where project_id = p_project and status = 'pending';
  if not found then raise exception 'لا يوجد طلب إغلاق معلّق' using errcode = 'check_violation'; end if;
  perform private.write_audit('project.close_cancel', 'projects', p_project::text, jsonb_build_object('name', pr.name), null, pr.section);
end $$;

create function private.can_decide_close(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_decide_advance(pid)
     and exists (select 1 from public.project_closures c
                  where c.project_id = pid and c.status = 'pending' and c.requested_by is distinct from private.effective_uid())
$$;

create function public.decide_project_close(p_project uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; c public.project_closures; e jsonb; v_tasks int := 0;
begin
  select * into c from public.project_closures where project_id = p_project and status = 'pending' for update;
  if not found then
    raise exception 'لا يوجد طلب إغلاق بانتظار القرار' using errcode = 'check_violation';
  end if;
  select * into pr from public.projects where id = p_project for update;
  if not private.can_decide_close(p_project) then
    raise exception 'يعتمد الإغلاق قائد المرحلة، ولا يعتمد أحد طلبه' using errcode = 'insufficient_privilege';
  end if;
  if not coalesce(p_approve, false) and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'اكتب سبب الإعادة' using errcode = 'check_violation';
  end if;
  if p_approve and private.close_hard_count(private.close_blockers(p_project)) > 0 then
    raise exception 'ظهر مال أو طلب معلّق بعد الطلب. أعده لقائد المشروع' using errcode = 'check_violation';
  end if;

  if p_approve then
    for e in select * from jsonb_array_elements(c.exceptions) loop
      update public.project_requirements
         set exception_note = e ->> 'reason', exception_by = c.requested_by, exception_at = now()
       where id = (e ->> 'requirement_id')::uuid and project_id = p_project and done_at is null;
    end loop;
    update public.tasks set status = 'cancelled', updated_at = now()
     where project_id = p_project and status in ('open', 'review', 'returned');
    get diagnostics v_tasks = row_count;
    update public.feedback_forms set open = false where project_id = p_project and open;
  end if;

  update public.project_closures
     set status = case when p_approve then 'approved' else 'returned' end, tasks_closed = case when p_approve then v_tasks end,
         decided_by = private.effective_uid(), decided_at = now(),
         decision_note = nullif(left(btrim(coalesce(p_note, '')), 1000), '')
   where id = c.id;

  if p_approve then
    update public.projects set status = 'closed', closed_at = now(), closed_by = private.effective_uid(), updated_at = now()
     where id = p_project;
  end if;

  perform private.write_audit(case when p_approve then 'project.close' else 'project.close_return' end, 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'exceptions', jsonb_array_length(c.exceptions), 'tasks_closed', v_tasks),
    nullif(btrim(coalesce(p_note, '')), ''), pr.section);
  perform private.notify(u, 'project.close_decision',
    case when p_approve then 'أُغلق المشروع: ' else 'أُعيد طلب الإغلاق: ' end || pr.name,
    nullif(btrim(coalesce(p_note, '')), ''), '/projects/' || p_project || '/closing?s=close')
    from (select distinct x as u from unnest(array[c.requested_by, pr.leader_id]) x) s
   where u is not null and u is distinct from private.effective_uid();
end $$;

-- ---------------------------------------------------------------------
-- إعادة الفتح: مدير المشاريع وحده، بسبب مكتوب، ويعود المشروع للمرحلة 6
-- ---------------------------------------------------------------------
create function public.reopen_project(p_project uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects;
begin
  select * into pr from public.projects where id = p_project for update;
  if not found or not private.has_role_in('project_manager', pr.section, null) then
    raise exception 'إعادة فتح المشروع لمدير المشاريع' using errcode = 'insufficient_privilege';
  end if;
  if pr.status <> 'closed' then
    raise exception 'المشروع ليس مغلقاً' using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'اكتب سبب إعادة الفتح' using errcode = 'check_violation';
  end if;
  update public.projects set status = 'active', closed_at = null, closed_by = null, updated_at = now() where id = p_project;
  insert into public.project_closures (project_id, kind, requested_by, note, status, decided_by, decided_at)
  values (p_project, 'reopen', private.effective_uid(), left(btrim(p_reason), 1000), 'approved', private.effective_uid(), now());
  perform private.write_audit('project.reopen', 'projects', p_project::text, jsonb_build_object('name', pr.name), btrim(p_reason), pr.section);
  perform private.notify(u, 'project.reopen', 'أُعيد فتح المشروع: ' || pr.name, btrim(p_reason),
                         '/projects/' || p_project || '/closing?s=close')
    from (select distinct x as u from unnest(array[pr.leader_id, pr.stage_leader_id]) x) s
   where u is not null and u is distinct from private.effective_uid();
end $$;

-- ---------------------------------------------------------------------
-- القراءة والصلاحيات
-- ---------------------------------------------------------------------
alter table public.project_closures enable row level security;
create policy project_closures_read on public.project_closures for select to authenticated
  using (private.can_view_project(project_id));
revoke all on public.project_closures from anon;
grant select on public.project_closures to authenticated;

revoke execute on function private.project_is_locked(uuid) from public, anon;
revoke execute on function private.project_lock_guard() from public, anon, authenticated;
revoke execute on function private.project_row_guard() from public, anon, authenticated;
revoke execute on function private.close_blockers(uuid) from public, anon, authenticated;
revoke execute on function private.close_hard_count(jsonb) from public, anon;
revoke execute on function private.can_decide_close(uuid) from public, anon;
grant execute on function private.project_is_locked(uuid) to authenticated;
grant execute on function private.can_decide_close(uuid) to authenticated;

revoke execute on function public.project_close_state(uuid) from public, anon;
revoke execute on function public.request_project_close(uuid, text, jsonb) from public, anon;
revoke execute on function public.cancel_project_close(uuid) from public, anon;
revoke execute on function public.decide_project_close(uuid, boolean, text) from public, anon;
revoke execute on function public.reopen_project(uuid, text) from public, anon;
grant execute on function public.project_close_state(uuid) to authenticated;
grant execute on function public.request_project_close(uuid, text, jsonb) to authenticated;
grant execute on function public.cancel_project_close(uuid) to authenticated;
grant execute on function public.decide_project_close(uuid, boolean, text) to authenticated;
grant execute on function public.reopen_project(uuid, text) to authenticated;
