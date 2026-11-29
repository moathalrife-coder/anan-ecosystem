-- =====================================================================
-- منظومة عنان — صلاحيات الاعتماد القابلة للتغيير
-- لكل نقطة اعتماد قاعدة عامة، ويجوز استثناء مشروع بعينه. القيم الافتراضية
-- مطابقة لملف التسليم، فلا يتغير شيء حتى يعدّلها مدير المشاريع.
-- الثوابت لا تمر من هنا: فصل الأقسام، ولا يعتمد أحد طلبه بنفسه، وسجل التدقيق،
-- ومنح الأدوار، وقواعد المال (لا صرف فوق المتبقي).
-- =====================================================================

create table public.approval_rules (
  id          uuid primary key default gen_random_uuid(),
  key         text not null,
  project_id  uuid references public.projects (id) on delete cascade,  -- فارغ = القاعدة العامة
  value       text not null,
  updated_by  uuid references public.profiles (id),
  updated_at  timestamptz not null default now(),
  unique nulls not distinct (key, project_id)
);
create index approval_rules_project_idx on public.approval_rules (project_id);

-- الخيارات المسموحة لكل نقطة، وأولها الافتراضي
create function private.rule_options(k text) returns text[]
language sql immutable set search_path = '' as $$
  select case k
    when 'proposal_chain'   then array['full', 'skip_top']
    when 'team_approval'    then array['stage_then_pm', 'stage_only', 'pm_only']
    when 'phase_advance'    then array['stage_leader', 'project_manager']
    when 'plan_approval'    then array['project_leader', 'stage_leader']
    when 'move_normal'      then array['stage_leader', 'project_manager', 'project_leader']
    when 'move_emergency'   then array['project_manager', 'stage_leader', 'project_leader']
    when 'invoice_approval' then array['accountant', 'accountant_or_stage']
  end
$$;

-- النقاط التي تقبل استثناء مشروع (مسار المقترح يسبق وجود المشروع)
create function private.rule_per_project(k text) returns boolean
language sql immutable set search_path = '' as $$
  select k <> 'proposal_chain'
$$;

-- القاعدة النافذة: استثناء المشروع، ثم العامة، ثم الافتراضي
create function private.rule(k text, pid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select r.value from public.approval_rules r where r.key = k and pid is not null and r.project_id = pid),
    (select r.value from public.approval_rules r where r.key = k and r.project_id is null),
    (private.rule_options(k))[1])
$$;

-- تعديل قاعدة: عامة أو استثناء لمشروع. p_value فارغ مع مشروع = إلغاء الاستثناء (يرجع للعامة)
create function public.set_approval_rule(p_key text, p_project uuid, p_value text) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_old text;
begin
  if private.rule_options(p_key) is null then
    raise exception 'نقطة اعتماد غير معروفة' using errcode = 'check_violation';
  end if;
  if p_project is null then
    if not private.has_role('project_manager') then
      raise exception 'يعدّل صلاحيات الاعتماد مدير المشاريع' using errcode = 'insufficient_privilege';
    end if;
  else
    if not private.rule_per_project(p_key) then
      raise exception 'هذه النقطة عامة فقط' using errcode = 'check_violation';
    end if;
    select * into pr from public.projects where id = p_project;
    if not found or not private.has_role_in('project_manager', pr.section, null) then
      raise exception 'يستثني المشروع مدير المشاريع' using errcode = 'insufficient_privilege';
    end if;
  end if;
  if p_value is not null and not (p_value = any (private.rule_options(p_key))) then
    raise exception 'خيار غير صالح' using errcode = 'check_violation';
  end if;
  v_old := private.rule(p_key, p_project);
  if p_value is null then
    if p_project is null then raise exception 'اختر خياراً' using errcode = 'check_violation'; end if;
    delete from public.approval_rules where key = p_key and project_id = p_project;
  else
    insert into public.approval_rules (key, project_id, value, updated_by)
    values (p_key, p_project, p_value, private.effective_uid())
    on conflict (key, project_id) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform private.write_audit('settings.approval_rule', 'approval_rules', p_key,
    jsonb_build_object('project', p_project, 'name', pr.name, 'from', v_old, 'to', coalesce(p_value, 'عام')), null, pr.section);
end $$;

-- من يعتمد فواتير مشروع: المحاسب ومن مُنح «اعتماد الفواتير» ومدير المشاريع، وقائد المرحلة إن سمحت القاعدة (لا فواتيره)
create function private.can_approve_invoice(pid uuid, creator uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects p where p.id = pid and (
    private.can_approve_invoices(p.section)
    or (private.rule('invoice_approval', pid) = 'accountant_or_stage'
        and private.has_role_in('stage_leader', p.section, p.stage_level)
        and creator is distinct from private.effective_uid())))
$$;

-- من يعتمد خطط اللجان: قائد المشروع ومن فوقه، أو قائد المرحلة ومدير المشاريع فقط
create function private.can_decide_plan(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_project(pid) and (
    private.rule('plan_approval', pid) = 'project_leader'
    or exists (select 1 from public.projects p where p.id = pid
                and (private.has_role_in('stage_leader', p.section, p.stage_level) or private.has_role_in('project_manager', p.section, null))))
$$;

-- من يعتمد الانتقال بين المراحل
create function private.can_decide_advance(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects p where p.id = pid and (
    private.has_role_in('project_manager', p.section, null)
    or (private.rule('phase_advance', pid) = 'stage_leader' and private.has_role_in('stage_leader', p.section, p.stage_level))))
$$;

-- قراءة القواعد لكل الداخليين (لتعرض الشاشات من يعتمد)
alter table public.approval_rules enable row level security;
create policy approval_rules_read on public.approval_rules for select to authenticated using (private.is_internal());
revoke all on public.approval_rules from anon;
grant select on public.approval_rules to authenticated;

-- ---------------------------------------------------------------------
-- الدوال القديمة تقرأ القواعد بدل القيم الثابتة (نفس السلوك حتى تتغير القاعدة)
-- ---------------------------------------------------------------------

create or replace function public.submit_proposal(p_id uuid) returns public.proposal_step
language plpgsql security definer set search_path = '' as $$
declare p public.proposals; v_step public.proposal_step; v_title text;
begin
  select * into p from public.proposals where id = p_id for update;
  if not found or p.author_id is distinct from private.effective_uid() then
    raise exception 'المقترح غير موجود' using errcode = 'insufficient_privilege';
  end if;
  if p.status not in ('draft', 'returned') then
    raise exception 'المقترح مرفوع بالفعل' using errcode = 'check_violation';
  end if;
  if p.type_id is null or p.starts_on is null or p.ends_on is null or coalesce(p.target_count, 0) < 1
     or length(btrim(coalesce(p.idea, ''))) < 3 or length(btrim(coalesce(p.goals, ''))) < 3 then
    raise exception 'أكمل بيانات البطاقة الإلزامية والأهداف قبل الإرسال' using errcode = 'check_violation';
  end if;
  if public.proposal_total(p.budget) <= 0 then
    raise exception 'أدخل الميزانية التقديرية قبل الإرسال' using errcode = 'check_violation';
  end if;

  if p.status = 'returned' and p.step is not null then
    v_step := p.step;  -- يرجع لمن أعاده
  elsif private.has_role_in('project_manager', p.section, null) then
    v_step := case when private.rule('proposal_chain', null) = 'skip_top' then 'commission'::public.proposal_step else 'top_management'::public.proposal_step end;
  elsif private.has_role_in('stage_leader', p.section, p.stage_level) or private.has_role_in('top_management', p.section, null) then
    v_step := 'project_manager';
  else
    v_step := 'stage_leader';
  end if;

  perform set_config('anan.proposal_rpc', 'on', true);
  update public.proposals set status = 'submitted', step = v_step, submitted_at = now() where id = p_id;
  perform set_config('anan.proposal_rpc', 'off', true);

  perform private.log_approval('proposal', p_id, null, p.section, 'author', 'submit');
  perform private.write_audit('proposal.submit', 'proposals', p_id::text,
    jsonb_build_object('name', p.name, 'to_step', v_step), null, p.section);

  v_title := 'مقترح بانتظار قرارك: ' || p.name;
  perform private.notify_role(case v_step when 'stage_leader' then 'stage_leader'::public.app_role
                                          when 'top_management' then 'top_management'::public.app_role
                                          else 'project_manager'::public.app_role end,
                              p.section, case when v_step = 'stage_leader' then p.stage_level end,
                              'proposal.review', v_title, null, '/projects/proposals/' || p_id);
  return v_step;
end $$;

create or replace function public.decide_proposal(p_id uuid, p_card text, p_budget text, p_card_note text, p_budget_note text)
returns public.proposal_status
language plpgsql security definer set search_path = '' as $$
declare p public.proposals; v_status public.proposal_status; v_next public.proposal_step; v_decision text;
begin
  select * into p from public.proposals where id = p_id for update;
  if not found or p.status <> 'submitted' or p.step = 'commission' then
    raise exception 'المقترح ليس بانتظار قرار' using errcode = 'check_violation';
  end if;
  if not private.can_decide_step(p.step, p.section, p.stage_level) then
    raise exception 'القرار في هذه الخطوة ليس لك' using errcode = 'insufficient_privilege';
  end if;
  if p_card not in ('ok', 'back', 'no') or p_budget not in ('ok', 'back', 'no') then
    raise exception 'قرار غير صالح' using errcode = 'check_violation';
  end if;
  if (p_card <> 'ok' and length(btrim(coalesce(p_card_note, ''))) < 3)
     or (p_budget <> 'ok' and length(btrim(coalesce(p_budget_note, ''))) < 3) then
    raise exception 'اكتب ملاحظة لكل جزء لم تعتمده' using errcode = 'check_violation';
  end if;

  if p_card = 'no' or p_budget = 'no' then
    v_status := 'rejected'; v_next := p.step; v_decision := 'reject';
  elsif p_card = 'back' or p_budget = 'back' then
    v_status := 'returned'; v_next := p.step; v_decision := 'return';
  else
    v_status := 'submitted'; v_decision := 'approve';
    v_next := case p.step when 'stage_leader' then 'project_manager'::public.proposal_step
                          when 'project_manager' then case when private.rule('proposal_chain', null) = 'skip_top' then 'commission'::public.proposal_step else 'top_management'::public.proposal_step end
                          else 'commission'::public.proposal_step end;
  end if;

  perform set_config('anan.proposal_rpc', 'on', true);
  update public.proposals
     set status = v_status, step = v_next,
         decided_at = case when v_status in ('rejected') then now() else decided_at end
   where id = p_id;
  perform set_config('anan.proposal_rpc', 'off', true);

  perform private.log_approval('proposal', p_id, null, p.section, p.step::text, v_decision,
                               p_card, p_budget, p_card_note, p_budget_note);
  perform private.write_audit('approval.proposal', 'proposals', p_id::text,
    jsonb_build_object('name', p.name, 'step', p.step, 'decision', v_decision, 'card', p_card, 'budget', p_budget),
    null, p.section);

  if v_status = 'submitted' then
    perform private.notify_role(case v_next when 'project_manager' then 'project_manager'::public.app_role
                                            when 'top_management' then 'top_management'::public.app_role
                                            else 'project_manager'::public.app_role end,
                                p.section, null,
                                'proposal.review',
                                case when v_next = 'commission' then 'مقترح جاهز للتعميد: ' else 'مقترح بانتظار قرارك: ' end || p.name,
                                null, '/projects/proposals/' || p_id);
  end if;
  perform private.notify(p.author_id, 'proposal.decision',
    case v_decision when 'approve' then 'اعتُمد مقترحك في خطوة ورُفع لما بعدها: '
                    when 'return' then 'أُعيد مقترحك للتعديل: '
                    else 'رُفض مقترحك: ' end || p.name,
    null, '/projects/proposals/' || p_id);
  return v_status;
end $$;

create or replace function public.submit_team(p_project uuid, p_note text default null) returns public.team_status
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_empty int; v_nohead int; v_next public.team_status; v_rule text := private.rule('team_approval', p_project);
begin
  select * into pr from public.projects where id = p_project for update;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'لا تملك رفع فريق هذا المشروع' using errcode = 'insufficient_privilege';
  end if;
  if pr.team_status not in ('draft', 'returned') then
    raise exception 'الفريق مرفوع أو معتمد بالفعل' using errcode = 'check_violation';
  end if;
  select count(*) filter (where n = 0), count(*) filter (where n > 0 and heads <> 1)
    into v_empty, v_nohead
    from (select c, (select count(*) from public.team_members tm where tm.project_id = p_project and tm.committee = c) n,
                    (select count(*) from public.team_members tm where tm.project_id = p_project and tm.committee = c and tm.is_head) heads
            from unnest(pr.active_committees) c) s;
  if v_empty > 0 then
    raise exception 'كل لجنة مفعّلة تحتاج عضواً واحداً على الأقل' using errcode = 'check_violation';
  end if;
  if v_nohead > 0 then
    raise exception 'عيّن مسؤولاً لكل لجنة' using errcode = 'check_violation';
  end if;

  if private.has_role_in('project_manager', pr.section, null) then
    v_next := 'approved';
  elsif v_rule = 'pm_only' then
    v_next := 'pm_review';
  elsif private.has_role_in('stage_leader', pr.section, pr.stage_level) then
    v_next := case when v_rule = 'stage_only' then 'approved'::public.team_status else 'pm_review'::public.team_status end;
  else
    v_next := 'stage_review';
  end if;

  update public.projects set team_status = v_next where id = p_project;
  perform private.log_approval('team', p_project, p_project, pr.section, 'author', 'submit', null, null, null, null, p_note);
  perform private.write_audit('team.submit', 'projects', p_project::text, jsonb_build_object('name', pr.name, 'to', v_next), null, pr.section);
  perform private.complete_action(p_project, 'team.submit');

  if v_next = 'approved' then
    perform private.team_approved(p_project);
  elsif v_next = 'pm_review' then
    perform private.notify_role('project_manager', pr.section, null, 'team.review',
      'فريق بانتظار اعتمادك: ' || pr.name, null, '/projects/' || p_project || '/team');
  else
    perform private.notify_role('stage_leader', pr.section, pr.stage_level, 'team.review',
      'فريق بانتظار اعتمادك: ' || pr.name, null, '/projects/' || p_project || '/team');
  end if;
  return v_next;
end $$;

create or replace function public.decide_team(p_project uuid, p_approve boolean, p_note text) returns public.team_status
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_pm boolean; v_step text; v_next public.team_status; v_requester uuid;
begin
  select * into pr from public.projects where id = p_project for update;
  if not found or pr.team_status not in ('stage_review', 'pm_review') then
    raise exception 'الفريق ليس بانتظار اعتماد' using errcode = 'check_violation';
  end if;
  v_pm := private.has_role_in('project_manager', pr.section, null);
  if pr.team_status = 'stage_review' and not (v_pm or private.has_role_in('stage_leader', pr.section, pr.stage_level)) then
    raise exception 'اعتماد الفريق في هذه الخطوة لقائد المرحلة' using errcode = 'insufficient_privilege';
  end if;
  if pr.team_status = 'pm_review' and not v_pm then
    raise exception 'اعتماد الفريق في هذه الخطوة لمدير المشاريع' using errcode = 'insufficient_privilege';
  end if;
  if not p_approve and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'اكتب سبب الإعادة' using errcode = 'check_violation';
  end if;

  v_step := case when pr.team_status = 'stage_review' and not v_pm then 'stage_leader' else 'project_manager' end;
  v_next := case when not p_approve then 'returned'::public.team_status
                 when v_step = 'stage_leader' and private.rule('team_approval', p_project) <> 'stage_only' then 'pm_review'::public.team_status
                 else 'approved'::public.team_status end;

  perform private.log_approval('team', p_project, p_project, pr.section, v_step,
                               case when p_approve then 'approve' else 'return' end, null, null, null, null, p_note);
  perform private.write_audit('approval.team', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'step', v_step, 'approved', p_approve), null, pr.section);

  select a.actor_id into v_requester from public.approvals a
   where a.entity = 'team' and a.entity_id = p_project and a.decision = 'submit' order by a.at desc limit 1;

  if v_next = 'approved' then
    perform private.team_approved(p_project);
    perform private.notify(coalesce(v_requester, pr.leader_id), 'team.decision', 'اعتُمد فريق المشروع: ' || pr.name,
                           nullif(btrim(p_note), ''), '/projects/' || p_project || '/team');
  else
    update public.projects set team_status = v_next where id = p_project;
    if v_next = 'pm_review' then
      perform private.notify_role('project_manager', pr.section, null, 'team.review',
        'فريق اعتمده قائد المرحلة وينتظر اعتمادك: ' || pr.name, null, '/projects/' || p_project || '/team');
    else
      perform private.notify(coalesce(v_requester, pr.leader_id), 'team.decision', 'أُعيد فريق المشروع للتعديل: ' || pr.name,
                             nullif(btrim(p_note), ''), '/projects/' || p_project || '/team');
    end if;
  end if;
  return v_next;
end $$;

create or replace function public.request_phase_advance(p_project uuid, p_note text, p_exceptions jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_missing int; v_id uuid; v_ex jsonb;
begin
  select * into pr from public.projects where id = p_project for update;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'لا تملك طلب الانتقال لهذا المشروع' using errcode = 'insufficient_privilege';
  end if;
  if pr.current_phase >= 6 then
    raise exception 'المشروع في المرحلة الأخيرة' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.phase_transitions t where t.project_id = p_project and t.status = 'pending') then
    raise exception 'يوجد طلب انتقال بانتظار القرار' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(coalesce(p_exceptions, '[]'::jsonb)) <> 'array' then
    raise exception 'صيغة الاستثناءات غير صحيحة' using errcode = 'check_violation';
  end if;

  -- الاستثناءات المقبولة: متطلب ناقص من المرحلة الحالية، بسبب مكتوب
  select coalesce(jsonb_agg(jsonb_build_object('requirement_id', r.id, 'title', r.title, 'reason', btrim(x->>'reason'))), '[]'::jsonb)
    into v_ex
    from jsonb_array_elements(coalesce(p_exceptions, '[]'::jsonb)) x
    join public.project_requirements r on r.id = (x->>'requirement_id')::uuid
   where r.project_id = p_project and r.phase = pr.current_phase and r.done_at is null
     and length(btrim(coalesce(x->>'reason', ''))) >= 3;

  select count(*) into v_missing from public.project_requirements r
   where r.project_id = p_project and r.phase = pr.current_phase and r.done_at is null
     and not exists (select 1 from jsonb_array_elements(v_ex) e where (e->>'requirement_id')::uuid = r.id);
  if v_missing > 0 then
    raise exception 'أكمل المتطلبات الناقصة أو اطلب استثناءً لكل منها بسبب' using errcode = 'check_violation';
  end if;

  insert into public.phase_transitions (project_id, section, from_phase, to_phase, requested_by, note, exceptions)
  values (p_project, pr.section, pr.current_phase, pr.current_phase + 1, private.effective_uid(), nullif(btrim(p_note), ''), v_ex)
  returning id into v_id;

  perform private.log_approval('phase_transition', v_id, p_project, pr.section, 'request', 'request', null, null, null, null, p_note);
  perform private.write_audit('phase.request', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'from', pr.current_phase, 'to', pr.current_phase + 1, 'exceptions', jsonb_array_length(v_ex)),
    null, pr.section);
  perform private.notify_role(case when private.rule('phase_advance', p_project) = 'project_manager' then 'project_manager'::public.app_role else 'stage_leader'::public.app_role end,
    pr.section, case when private.rule('phase_advance', p_project) = 'project_manager' then null else pr.stage_level end, 'phase.request',
    'طلب انتقال مرحلة بانتظار قرارك: ' || pr.name, null, '/projects/' || p_project || '/stages');
  return v_id;
end $$;

create or replace function public.decide_phase_advance(p_transition uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.phase_transitions; pr public.projects; e jsonb;
begin
  select * into t from public.phase_transitions where id = p_transition for update;
  if not found or t.status <> 'pending' then
    raise exception 'الطلب ليس بانتظار قرار' using errcode = 'check_violation';
  end if;
  select * into pr from public.projects where id = t.project_id for update;
  if not private.can_decide_advance(pr.id) then
    raise exception 'اعتماد الانتقال في هذا المشروع ليس لك' using errcode = 'insufficient_privilege';
  end if;
  if not p_approve and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'اكتب سبب الإعادة' using errcode = 'check_violation';
  end if;
  if pr.current_phase <> t.from_phase then
    raise exception 'تغيّرت مرحلة المشروع منذ الطلب' using errcode = 'check_violation';
  end if;

  update public.phase_transitions
     set status = case when p_approve then 'approved' else 'returned' end,
         decided_by = private.effective_uid(), decided_at = now(), decision_note = nullif(btrim(p_note), '')
   where id = p_transition;

  if p_approve then
    for e in select * from jsonb_array_elements(t.exceptions) loop
      update public.project_requirements
         set exception_note = e->>'reason', exception_by = t.requested_by, exception_at = now()
       where id = (e->>'requirement_id')::uuid and project_id = t.project_id;
    end loop;
    update public.projects set current_phase = t.to_phase where id = t.project_id;
  end if;

  perform private.log_approval('phase_transition', p_transition, t.project_id, t.section, 'stage_leader',
    case when p_approve then 'approve' else 'return' end, null, null, null, null, p_note);
  perform private.write_audit('approval.phase', 'projects', t.project_id::text,
    jsonb_build_object('name', pr.name, 'from', t.from_phase, 'to', t.to_phase, 'approved', p_approve,
                       'exceptions', jsonb_array_length(t.exceptions)), null, t.section);
  perform private.notify(t.requested_by, 'phase.decision',
    case when p_approve then 'اعتُمد انتقال المشروع للمرحلة ' || t.to_phase || ': ' else 'أُعيد طلب الانتقال: ' end || pr.name,
    nullif(btrim(p_note), ''), '/projects/' || t.project_id || '/stages');
end $$;

create or replace function public.submit_plan_parts(p_project uuid, p_committee public.committee, p_parts text[], p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.projects; p text; r public.committee_plan_parts;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_submit_plan(p_project, p_committee) then
    raise exception 'رفع الخطة لمسؤول اللجنة' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(array_length(p_parts, 1), 0) = 0 then
    raise exception 'اختر جزءاً مكتملاً واحداً على الأقل' using errcode = 'check_violation';
  end if;
  foreach p in array p_parts loop
    r := private.plan_part_row(p_project, p_committee, p);
    if r.status not in ('draft', 'returned') then
      raise exception 'أحد الأجزاء مرفوع أو معتمد بالفعل' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from public.committee_plan_items i
                    where i.project_id = p_project and i.committee = p_committee and i.part = p) then
      raise exception 'لا يُرفع جزء فارغ' using errcode = 'check_violation';
    end if;
    update public.committee_plan_parts
       set status = 'submitted', submitted_at = now(), submitted_by = private.effective_uid(), note = null
     where project_id = p_project and committee = p_committee and part = p;
  end loop;
  perform private.notify(case when private.rule('plan_approval', p_project) = 'stage_leader' then pr.stage_leader_id else pr.leader_id end, 'plan.review', 'خطة لجنة بانتظار اعتمادك: ' || pr.name,
                         nullif(btrim(p_note), ''), '/projects/' || p_project || '/committees/' || p_committee);
  perform private.write_audit('plan.submit', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'committee', p_committee, 'parts', p_parts), null, pr.section);
  perform private.plans_check(p_project, p_committee);
end $$;

create or replace function public.decide_plan_part(p_project uuid, p_committee public.committee, p_part text, p_decision text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.projects; r public.committee_plan_parts; v_to public.plan_status; v_head uuid;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_decide_plan(p_project) then
    raise exception 'اعتماد الخطط في هذا المشروع ليس لك' using errcode = 'insufficient_privilege';
  end if;
  r := private.plan_part_row(p_project, p_committee, p_part);
  if p_decision = 'approve' and r.status = 'submitted' then
    v_to := 'approved';
  elsif p_decision = 'return' and r.status in ('submitted', 'approved') then
    if length(btrim(coalesce(p_note, ''))) < 3 then
      raise exception 'اكتب سبب الإعادة' using errcode = 'check_violation';
    end if;
    v_to := 'returned';
  else
    raise exception 'لا يمكن هذا القرار على هذا الجزء الآن' using errcode = 'check_violation';
  end if;
  update public.committee_plan_parts
     set status = v_to, decided_at = now(), decided_by = private.effective_uid(),
         note = case when v_to = 'returned' then btrim(p_note) end
   where project_id = p_project and committee = p_committee and part = p_part;

  select tm.user_id into v_head from public.team_members tm
   where tm.project_id = p_project and tm.committee = p_committee and tm.is_head limit 1;
  perform private.notify(coalesce(v_head, r.submitted_by), 'plan.decision',
    case when v_to = 'approved' then 'اعتُمد جزء من خطة لجنتك: ' else 'أُعيد جزء من خطة لجنتك للتعديل: ' end || pr.name,
    case when v_to = 'returned' then btrim(p_note) end, '/projects/' || p_project || '/committees/' || p_committee);
  perform private.write_audit('plan.decide', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'committee', p_committee, 'part', p_part, 'decision', v_to), null, pr.section);
  perform private.plans_check(p_project, p_committee);
end $$;

create or replace function private.decide_one_invoice(p_id uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.invoices; v_status text; v_word text;
begin
  select * into v from public.invoices where id = p_id for update;
  if not found then raise exception 'الفاتورة غير موجودة' using errcode = 'check_violation'; end if;
  if not private.can_approve_invoice(v.project_id, v.created_by) then
    raise exception 'يعتمد الفواتير المحاسب' using errcode = 'insufficient_privilege';
  end if;
  if v.status <> 'pending' then
    raise exception 'الفاتورة ليست بانتظار القرار' using errcode = 'check_violation';
  end if;
  if p_decision in ('return', 'reject') and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'اكتب السبب' using errcode = 'check_violation';
  end if;
  v_status := case p_decision when 'approve' then 'approved' when 'return' then 'returned' when 'reject' then 'rejected' end;
  if v_status is null then raise exception 'قرار غير معروف' using errcode = 'check_violation'; end if;
  v_word := case v_status when 'approved' then 'اعتُمدت' when 'returned' then 'أُعيدت للتصحيح' else 'رُفضت' end;
  update public.invoices set status = v_status, decision_note = nullif(btrim(p_note), ''), decided_by = private.effective_uid(), decided_at = now()
   where id = p_id;
  perform private.write_audit('invoice.' || p_decision, 'invoices', p_id::text,
    jsonb_build_object('project', v.project_id, 'total', v.total, 'vendor', v.vendor), nullif(btrim(p_note), ''));
  perform private.notify(v.created_by, 'invoice.decision', 'فاتورة ' || v.vendor || ': ' || v_word, nullif(btrim(p_note), ''),
                         '/projects/' || v.project_id || '/budget?inv=' || v.id)
   where v.created_by is distinct from private.effective_uid();
end $$;

create or replace function private.can_decide_move(m public.budget_moves) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects p where p.id = m.project_id and (
    private.has_role_in('project_manager', p.section, null)
    or (m.requested_by is distinct from private.effective_uid() and
        case private.rule(case when (select l.name from public.budget_lines l where l.id = m.from_line) = 'الطوارئ'
                               then 'move_emergency' else 'move_normal' end, m.project_id)
          when 'project_manager' then false
          when 'stage_leader' then private.has_role_in('stage_leader', p.section, p.stage_level)
          else private.can_edit_project(m.project_id) end)))
$$;

create or replace function public.request_budget_move(p_project uuid, p_from uuid, p_to uuid, p_amount numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare f public.budget_lines; t public.budget_lines; v_id uuid; pr public.projects; v_rule text;
begin
  if not private.can_edit_project(p_project) then
    raise exception 'يطلب المناقلة قائد المشروع' using errcode = 'insufficient_privilege';
  end if;
  if (select b.status from public.project_budgets b where b.project_id = p_project) is distinct from 'final' then
    raise exception 'الميزانية مسودة: عدّل البنود مباشرة' using errcode = 'check_violation';
  end if;
  select * into f from public.budget_lines where id = p_from and project_id = p_project;
  select * into t from public.budget_lines where id = p_to and project_id = p_project;
  if f.id is null or t.id is null or f.id = t.id then raise exception 'اختر بندين مختلفين' using errcode = 'check_violation'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'اكتب المبلغ' using errcode = 'check_violation'; end if;
  if p_amount > private.move_available(p_from) then
    raise exception 'المبلغ أكبر من المتاح في «%»', f.name using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'اكتب السبب' using errcode = 'check_violation'; end if;
  insert into public.budget_moves (project_id, from_line, to_line, amount, reason, requested_by)
  values (p_project, p_from, p_to, p_amount, btrim(p_reason), private.effective_uid()) returning id into v_id;
  perform private.write_audit('budget.move_request', 'budget_moves', v_id::text,
    jsonb_build_object('project', p_project, 'from', f.name, 'to', t.name, 'amount', p_amount));
  select * into pr from public.projects where id = p_project;
  v_rule := private.rule(case when f.name = 'الطوارئ' then 'move_emergency' else 'move_normal' end, p_project);
  if v_rule = 'project_leader' then
    -- القاعدة تسمح لقائد المشروع بالتنفيذ مباشرة: تُعتمد فوراً وتبقى في السجل
    update public.budget_lines set planned = planned - p_amount where id = p_from;
    update public.budget_lines set planned = planned + p_amount where id = p_to;
    update public.budget_moves set status = 'approved', decided_by = private.effective_uid(), decided_at = now(),
           decision_note = 'نُفّذت مباشرة حسب صلاحيات الاعتماد' where id = v_id;
    perform private.write_audit('budget.move_approve', 'budget_moves', v_id::text,
      jsonb_build_object('project', p_project, 'amount', p_amount, 'direct', true));
  elsif v_rule = 'project_manager' then
    perform private.notify_role('project_manager', pr.section, null, 'move.new',
      case when f.name = 'الطوارئ' then 'مناقلة من الطوارئ: ' else 'مناقلة بانتظار اعتمادك: ' end || pr.name,
      f.name || ' ← ' || t.name || ' · ' || p_amount || ' ر.س', '/projects/' || p_project || '/budget');
  else
    perform private.notify(pr.stage_leader_id, 'move.new', 'مناقلة بانتظار اعتمادك: ' || pr.name,
      f.name || ' ← ' || t.name || ' · ' || p_amount || ' ر.س', '/projects/' || p_project || '/budget')
     where pr.stage_leader_id is distinct from private.effective_uid();
  end if;
  return v_id;
end $$;


revoke execute on all functions in schema private from public, anon;
grant execute on function private.rule(text, uuid) to authenticated;
grant execute on function private.rule_options(text) to authenticated;
grant execute on function private.rule_per_project(text) to authenticated;
grant execute on function private.can_approve_invoice(uuid, uuid) to authenticated;
grant execute on function private.can_decide_plan(uuid) to authenticated;
grant execute on function private.can_decide_advance(uuid) to authenticated;
revoke execute on function public.set_approval_rule(text, uuid, text) from public, anon;
grant execute on function public.set_approval_rule(text, uuid, text) to authenticated;
