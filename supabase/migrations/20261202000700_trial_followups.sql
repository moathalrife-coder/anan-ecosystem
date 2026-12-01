-- =====================================================================
-- v0.38.0 — متابعات جولة التجربة (قرارات معاذ 2026-12-01)
--
-- 1. إيقاف لجنة يوقف كل ما يتعلق بها: متطلبات المراحل التي تخصها لا تُطلب،
--    ومهامها وطلبات احتياجها وتصاميمها المفتوحة تُلغى، ولا يُصرف من بندها،
--    ولا تُعتمد الميزانية وعلى بندها مبلغ. وإعادة تفعيلها تعيد متطلباتها.
-- 2. طلب الاحتياج يصل لقائد المشروع إن كانت اللجنة اللوجستية موقوفة.
-- 3. متطلب «مواقع اللقاءات مفحوصة» يكتمل حين يُفحص كل موقع.
-- 4. «المطلوب منك»: دالة واحدة تجمع ما ينتظر قرار المستخدم مما لم يكن يظهر.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. المتطلبات المرتبطة بلجنة
-- ---------------------------------------------------------------------
alter table public.phase_requirement_templates add column committee public.committee;
alter table public.project_requirements add column committee public.committee;

update public.phase_requirement_templates set committee = 'logistics'
 where auto_event in ('sites.checked', 'logistics_plan.approved');
update public.phase_requirement_templates set committee = 'media'
 where mode = 'manual' and title = 'الإعلان منشور';

update public.project_requirements r set committee = t.committee
  from public.phase_requirement_templates t
 where t.id = r.template_id and t.committee is not null;

-- علامة «لا ينطبق» تميّز ما أكملته المنظومة لأن لجنته موقوفة
create function private.na_note() returns text language sql immutable as $$
  select 'لا ينطبق: اللجنة موقوفة في هذا المشروع'::text
$$;

create function private.sync_committee_requirements(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_active public.committee[];
begin
  select active_committees into v_active from public.projects where id = pid;
  update public.project_requirements r
     set done_at = now(), done_by = null, proof_note = private.na_note()
   where r.project_id = pid and r.committee is not null and r.done_at is null
     and not (r.committee = any (v_active));
  update public.project_requirements r
     set done_at = null, done_by = null, proof_note = null
   where r.project_id = pid and r.committee is not null and r.done_by is null
     and r.proof_note = private.na_note() and r.committee = any (v_active);
end $$;
revoke execute on function private.sync_committee_requirements(uuid) from public, anon, authenticated;

-- متطلب جديد للمشروع يأخذ لجنته من قالبه
create function private.requirement_committee() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.committee is null and new.template_id is not null then
    select t.committee into new.committee from public.phase_requirement_templates t where t.id = new.template_id;
  end if;
  return new;
end $$;
create trigger project_requirements_committee before insert on public.project_requirements
  for each row execute function private.requirement_committee();

create function private.requirements_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.sync_committee_requirements(p.id) from (select distinct project_id as id from new_rows) p;
  return null;
end $$;
create trigger project_requirements_sync after insert on public.project_requirements
  referencing new table as new_rows for each statement execute function private.requirements_after_insert();

-- تغيّر اللجان المفعّلة: يوقف ما يخص اللجنة الموقوفة
create function private.projects_committees_stop() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_stopped public.committee[];
begin
  if new.active_committees is not distinct from old.active_committees then return new; end if;
  perform private.sync_committee_requirements(new.id);
  select coalesce(array_agg(c), '{}') into v_stopped
    from unnest(old.active_committees) c where not (c = any (new.active_committees));
  if cardinality(v_stopped) = 0 then return new; end if;
  update public.tasks set status = 'cancelled'
   where project_id = new.id and committee = any (v_stopped) and status in ('open', 'returned', 'review');
  update public.needs set status = 'cancelled'
   where project_id = new.id and committee = any (v_stopped) and status in ('new', 'to_buy', 'reserved');
  update public.design_requests set cancelled = true
   where project_id = new.id and committee = any (v_stopped) and not cancelled and status < 3;
  perform private.write_audit('committee.stop', 'projects', new.id::text,
    jsonb_build_object('name', new.name, 'stopped', v_stopped), null, new.section);
  return new;
end $$;
create trigger projects_committees_stop after update of active_committees on public.projects
  for each row execute function private.projects_committees_stop();

-- المشاريع القائمة: طبّق القاعدة الآن
select private.sync_committee_requirements(p.id) from public.projects p where p.status = 'active';

-- لا صرف من بند لجنة موقوفة
create or replace function private.can_spend_line(p_line uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.budget_lines l join public.projects p on p.id = l.project_id
                  where l.id = p_line and (
    case when l.committee is null then private.can_edit_project(l.project_id)
         else l.committee = any (p.active_committees) and private.can_write_plan(l.project_id, l.committee) end))
$$;

-- لا تُعتمد الميزانية وعلى بند لجنة موقوفة مبلغ
create or replace function public.finalize_budget(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.project_budgets; v_sum numeric; pr public.projects; v_stopped text;
begin
  if not private.can_edit_project(p_project) then
    raise exception 'يعتمد الميزانية التفصيلية قائد المشروع' using errcode = 'insufficient_privilege';
  end if;
  select * into b from public.project_budgets where project_id = p_project for update;
  if b.status = 'final' then return; end if;
  select * into pr from public.projects where id = p_project;
  select string_agg(l.name, '، ') into v_stopped from public.budget_lines l
   where l.project_id = p_project and l.committee is not null and l.planned > 0
     and not (l.committee = any (pr.active_committees));
  if v_stopped is not null then
    raise exception '% موقوفة وعليها مبلغ. انقله لبند آخر أولاً', v_stopped using errcode = 'check_violation';
  end if;
  select coalesce(sum(planned), 0) into v_sum from public.budget_lines where project_id = p_project;
  if v_sum <= 0 then
    raise exception 'وزّع الميزانية على البنود أولاً' using errcode = 'check_violation';
  end if;
  if b.cap is not null and v_sum > b.cap then
    raise exception 'مجموع البنود % أكبر من المعتمد %', v_sum, b.cap using errcode = 'check_violation';
  end if;
  update public.project_budgets set status = 'final', finalized_at = now(), finalized_by = private.effective_uid() where project_id = p_project;
  perform private.fire_event(p_project, 'budget.detailed');
  perform private.write_audit('budget.finalize', 'project_budgets', p_project::text, jsonb_build_object('total', v_sum, 'cap', b.cap));
  perform private.notify(pr.stage_leader_id, 'budget.final', 'اعتُمدت الميزانية التفصيلية', pr.name, '/projects/' || p_project || '/budget');
end $$;

-- ---------------------------------------------------------------------
-- 2. الاحتياج يصل لقائد المشروع إن كانت اللوجستية موقوفة
-- ---------------------------------------------------------------------
create function private.need_notify_leader() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pr public.projects;
begin
  if new.status <> 'new' then return null; end if;
  select * into pr from public.projects where id = new.project_id;
  if not ('logistics' = any (pr.active_committees))
     or not exists (select 1 from public.team_members tm
                     where tm.project_id = pr.id and tm.committee = 'logistics' and tm.is_head) then
    perform private.notify(pr.leader_id, 'need.new', 'احتياج جديد: ' || new.title, pr.name, '/projects/' || pr.id || '/needs')
     where pr.leader_id is distinct from private.effective_uid();
  end if;
  return null;
end $$;
create trigger needs_notify_leader after insert on public.needs
  for each row execute function private.need_notify_leader();

-- ---------------------------------------------------------------------
-- 3. «مواقع اللقاءات مفحوصة»: كل موقع في خطة اللوجستية له فحص
-- ---------------------------------------------------------------------
create function private.check_sites(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.committee_plan_items i where i.project_id = pid and i.committee = 'logistics' and i.part = 'sites')
     and not exists (select 1 from public.committee_plan_items i
                      where i.project_id = pid and i.committee = 'logistics' and i.part = 'sites'
                        and not exists (select 1 from public.site_checks c where c.item_id = i.id)) then
    perform private.fire_event(pid, 'sites.checked');
  end if;
end $$;
revoke execute on function private.check_sites(uuid) from public, anon, authenticated;

create function private.site_checks_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_sites(p.id) from (select distinct project_id as id from new_rows) p;
  return null;
end $$;
create trigger site_checks_done after insert on public.site_checks
  referencing new table as new_rows for each statement execute function private.site_checks_after();

-- المشاريع القائمة التي فُحصت مواقعها
select private.check_sites(p.id) from public.projects p where p.status = 'active';

-- ---------------------------------------------------------------------
-- 4. ما ينتظر قرارك (يكمل ما تحسبه الصفحة الرئيسية من المقترحات والفريق والانتقال والمال)
-- ---------------------------------------------------------------------
create function public.my_decisions()
returns table (kind text, project_id uuid, project_name text, title text, meta text, href text, n int, at timestamptz)
language sql stable security definer set search_path = '' as $$
  -- أجزاء خطط اللجان
  select 'plan', p.id, p.name, 'خطة لجنة'::text, pp.committee::text,
         '/projects/' || p.id || '/committees/' || pp.committee, count(*)::int, min(pp.submitted_at)
    from public.committee_plan_parts pp join public.projects p on p.id = pp.project_id
   where pp.status = 'submitted' and p.status = 'active' and private.can_decide_plan(p.id)
   group by p.id, p.name, pp.committee
  union all
  -- طلبات تعديل البطاقة والمواعيد
  select 'change', p.id, p.name, c.title, c.kind, '/projects/' || p.id || '/changes?c=' || c.id, 1, c.created_at
    from public.project_changes c join public.projects p on p.id = c.project_id
   where c.status = 'pending' and private.can_decide_change(c)
  union all
  -- التقرير الختامي
  select 'report', p.id, p.name, 'التقرير الختامي', null, '/projects/' || p.id || '/closing', 1, r.submitted_at
    from public.project_reports r join public.projects p on p.id = r.project_id
   where r.status = 'submitted' and private.can_decide_report(p.id)
  union all
  -- طلب إغلاق المشروع
  select 'close', p.id, p.name, 'إغلاق المشروع', null, '/projects/' || p.id || '/closing', 1, c.created_at
    from public.project_closures c join public.projects p on p.id = c.project_id
   where c.status = 'pending' and private.can_decide_close(p.id)
  union all
  -- احتياجات جديدة: لمسؤول اللوجستية، أو لقائد المشروع إن كانت موقوفة أو بلا مسؤول
  select 'need', p.id, p.name, 'احتياجات جديدة', null, '/projects/' || p.id || '/needs', count(*)::int, min(nd.created_at)
    from public.needs nd join public.projects p on p.id = nd.project_id
   where nd.status = 'new' and p.status = 'active'
     and (exists (select 1 from public.team_members tm where tm.project_id = p.id and tm.committee = 'logistics'
                   and tm.is_head and tm.user_id = private.effective_uid())
          or (p.leader_id = private.effective_uid()
              and (not ('logistics' = any (p.active_committees))
                   or not exists (select 1 from public.team_members tm where tm.project_id = p.id
                                   and tm.committee = 'logistics' and tm.is_head))))
   group by p.id, p.name
  union all
  -- محجوز من المستودع ينتظر التسليم: لمسؤول المستودع
  select 'stock', p.id, p.name, 'تسليم من المستودع', null, '/needs', count(*)::int, min(nd.created_at)
    from public.needs nd join public.projects p on p.id = nd.project_id
   where nd.status = 'reserved' and p.status = 'active' and private.has_role('warehouse_manager')
   group by p.id, p.name
  union all
  -- نموذج تصميم ينتظر اعتماد اللجنة: لمسؤولها
  select 'design', p.id, p.name, d.title, 'نموذج أولي', '/projects/' || p.id || '/needs', 1, d.updated_at
    from public.design_requests d join public.projects p on p.id = d.project_id
   where not d.cancelled and d.status = 2 and p.status = 'active'
     and exists (select 1 from public.team_members tm where tm.project_id = p.id and tm.committee = d.committee
                  and tm.is_head and tm.user_id = private.effective_uid())
  union all
  -- للمصممة: طلبات لم تبدأ، وما اعتُمد للطباعة
  select 'design_vendor', p.id, p.name, case when d.status = 0 then 'طلبات تصميم جديدة' else 'تصاميم للطباعة' end, null,
         '/needs', count(*)::int, min(d.created_at)
    from public.design_requests d join public.projects p on p.id = d.project_id
   where not d.cancelled and (d.status = 0 or (d.printed and d.status = 3)) and private.has_role('design_vendor')
   group by p.id, p.name, d.status = 0
  union all
  -- للمحاسب: فواتير دفعها أصحابها ولم يُصرف لهم
  select 'reimburse', null, null, 'مبالغ للاسترداد', sum(v.total)::text, '/finance', count(*)::int, min(v.decided_at)
    from public.invoices v
   where v.status = 'approved' and v.pay_method = 'personal' and v.reimbursed_at is null
     and private.has_role_in('accountant', v.section, null)
  having count(*) > 0
$$;
revoke execute on function public.my_decisions() from public, anon;
grant execute on function public.my_decisions() to authenticated;
