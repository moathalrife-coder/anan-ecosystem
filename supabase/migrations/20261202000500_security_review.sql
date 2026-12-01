-- =====================================================================
-- v0.37.0 — دفعة الأمان بعد المراجعة الشاملة (قرارات معاذ 2026-12-01)
--
-- 1. الدخول بحساب شخص آخر: أي قرار يُسجَّل باسم مدير المشاريع (الفاعل الحقيقي)
--    لا باسم صاحب الحساب، ولا يعتمد طلباً كتبه بنفسه وهو داخل بحساب غيره.
-- 2. فواتير مدير المشاريع (ومن مُنح اعتماد الفواتير) يعتمدها المحاسب؛ المحاسب يعتمد فاتورته.
-- 3. تقييمات المشرفين وملاحظات المدير عليهم سرية: للإدارة العليا ومدير المشاريع،
--    ولمن يمنحه مدير المشاريع رؤيتها بنطاق (الكل، قسم، مرحلة، لجنة، أشخاص).
-- 4. الأسماء والجوالات لا تظهر بين القسمين (من دوره على القسمين يرى الكل).
-- 5. صور الفواتير لمن رفعها أو دفعها، ولجنتها، وقيادة المشروع، والمالية.
-- 6. الصلاحيات الإضافية (الملف الصحي لكل المشاريع، اعتماد الفواتير) داخل قسم صاحبها.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. الدخول بحساب شخص آخر
-- ---------------------------------------------------------------------

-- محفز عام: أعمدة القرار (المعامل الأول) تُكتب باسم الفاعل الحقيقي أثناء الدخول بحساب آخر،
-- ويُمنع القرار إن كان صاحب الطلب (المعامل الثاني) هو الفاعل الحقيقي نفسه.
create function private.stamp_real_actor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_target uuid := private.on_behalf_of();
  n jsonb; o jsonb; c text; k text; changed boolean := false;
  v_decisions text[]; v_creators text[];
begin
  if v_target is null then return new; end if;
  v_decisions := string_to_array(tg_argv[0], ',');
  v_creators := case when tg_nargs > 1 then string_to_array(tg_argv[1], ',') else '{}'::text[] end;
  n := to_jsonb(new);
  o := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  foreach c in array v_decisions loop
    if n ->> c is not null and (n ->> c) is distinct from (o ->> c) then
      foreach k in array v_creators loop
        if n ->> k = auth.uid()::text then
          raise exception 'لا تعتمد طلباً كتبته بنفسك وأنت داخل بحساب غيرك' using errcode = 'insufficient_privilege';
        end if;
      end loop;
      if n ->> c = v_target::text then
        n := jsonb_set(n, array[c], to_jsonb(auth.uid()));
        changed := true;
      end if;
    end if;
  end loop;
  if changed then new := jsonb_populate_record(new, n); end if;
  return new;
end $$;
revoke execute on function private.stamp_real_actor() from public, anon, authenticated;

create trigger budget_moves_real_actor before insert or update on public.budget_moves
  for each row execute function private.stamp_real_actor('decided_by', 'requested_by');
create trigger committee_plan_parts_real_actor before insert or update on public.committee_plan_parts
  for each row execute function private.stamp_real_actor('decided_by', 'submitted_by');
create trigger invoices_real_actor before insert or update on public.invoices
  for each row execute function private.stamp_real_actor('decided_by,reimbursed_by', 'created_by,payer_id');
create trigger phase_transitions_real_actor before insert or update on public.phase_transitions
  for each row execute function private.stamp_real_actor('decided_by', 'requested_by');
create trigger project_changes_real_actor before insert or update on public.project_changes
  for each row execute function private.stamp_real_actor('decided_by,stage_by', 'requested_by');
create trigger project_closures_real_actor before insert or update on public.project_closures
  for each row execute function private.stamp_real_actor('decided_by', 'requested_by');
create trigger project_reports_real_actor before insert or update on public.project_reports
  for each row execute function private.stamp_real_actor('decided_by', 'submitted_by');
create trigger task_deliveries_real_actor before insert or update on public.task_deliveries
  for each row execute function private.stamp_real_actor('reviewed_by', 'delivered_by');
create trigger project_requirements_real_actor before insert or update on public.project_requirements
  for each row execute function private.stamp_real_actor('done_by,exception_by');
create trigger project_budgets_real_actor before insert or update on public.project_budgets
  for each row execute function private.stamp_real_actor('finalized_by');
create trigger custody_settlements_real_actor before insert or update on public.custody_settlements
  for each row execute function private.stamp_real_actor('settled_by');
create trigger needs_real_actor before insert or update on public.needs
  for each row execute function private.stamp_real_actor('handled_by');
create trigger project_evaluations_real_actor before insert or update on public.project_evaluations
  for each row execute function private.stamp_real_actor('completed_by');
create trigger projects_real_actor before insert or update on public.projects
  for each row execute function private.stamp_real_actor('closed_by');
create trigger team_meetings_real_actor before insert or update on public.team_meetings
  for each row execute function private.stamp_real_actor('closed_by');
create trigger site_checks_real_actor before insert or update on public.site_checks
  for each row execute function private.stamp_real_actor('checked_by');
create trigger suggestions_real_actor before insert or update on public.suggestions
  for each row execute function private.stamp_real_actor('replied_by');
create trigger tasks_real_actor before insert or update on public.tasks
  for each row execute function private.stamp_real_actor('done_by');

-- سلسلة المقترح تُسجَّل أصلاً باسم الفاعل الحقيقي؛ ويُمنع اعتماد مقترحك وأنت داخل بحساب غيرك
create function private.approval_self_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.on_behalf_of is not null and new.decision in ('approve', 'commission') and (
       (new.entity = 'proposal' and exists (select 1 from public.proposals p where p.id = new.entity_id and p.author_id = new.actor_id))
    or (new.entity = 'phase_transition' and exists (select 1 from public.phase_transitions t where t.id = new.entity_id and t.requested_by = new.actor_id))) then
    raise exception 'لا تعتمد طلباً كتبته بنفسك وأنت داخل بحساب غيرك' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
revoke execute on function private.approval_self_guard() from public, anon, authenticated;
create trigger approvals_self_guard before insert on public.approvals
  for each row execute function private.approval_self_guard();

-- ---------------------------------------------------------------------
-- 6. الصلاحيات الإضافية داخل قسم صاحبها
-- ---------------------------------------------------------------------
create function private.has_grant_in(g public.grant_key, s public.section) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_grant(g) and exists (
    select 1 from public.user_roles ur
     where ur.user_id = private.effective_uid() and ur.role <> 'design_vendor'
       and (ur.section is null or s is null or ur.section = s))
$$;
grant execute on function private.has_grant_in(public.grant_key, public.section) to authenticated;

create or replace function private.can_approve_invoices(s public.section) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role_in('accountant', s, null) or private.has_grant_in('approve_invoices', s)
      or private.has_role_in('project_manager', s, null)
$$;

create or replace function private.can_view_finance(s public.section) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role_in('accountant', s, null) or private.has_role_in('project_manager', s, null)
      or private.has_role_in('top_management', s, null) or private.has_grant_in('approve_invoices', s)
$$;

create or replace function private.can_view_all_participants(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
     where p.id = pid and (
          private.is_admin_in(p.section)
       or private.can_edit_project(pid)
       or private.has_grant_in('health_all_projects', p.section)
       or private.is_food_member(pid)))
$$;

create or replace function private.can_view_health(pid uuid, gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
     where p.id = pid and (
          private.is_admin_in(p.section)
       or private.can_edit_project(pid)
       or private.has_grant_in('health_all_projects', p.section)
       or private.is_group_supervisor(gid)))
$$;

-- ---------------------------------------------------------------------
-- 2. فواتير مدير المشاريع يعتمدها المحاسب
-- ---------------------------------------------------------------------
-- فاتورتي: رفعتها أو دفعتها (بحسابي أو وأنا داخل بحساب غيري)
create function private.is_own_invoice(v public.invoices) returns boolean
language sql stable security definer set search_path = '' as $$
  select v.created_by in (private.effective_uid(), auth.uid()) or v.payer_id in (private.effective_uid(), auth.uid())
$$;
grant execute on function private.is_own_invoice(public.invoices) to authenticated;

create or replace function private.decide_one_invoice(p_id uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.invoices; v_status text; v_word text;
begin
  select * into v from public.invoices where id = p_id for update;
  if not found then raise exception 'الفاتورة غير موجودة' using errcode = 'check_violation'; end if;
  if not private.can_approve_invoice(v.project_id, v.created_by) then
    raise exception 'يعتمد الفواتير المحاسب' using errcode = 'insufficient_privilege';
  end if;
  if private.is_own_invoice(v) and not private.has_role_in('accountant', v.section, null) then
    raise exception 'فاتورتك يعتمدها المحاسب' using errcode = 'insufficient_privilege';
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

-- الاعتماد الجماعي يتخطى فواتيرك (يعتمدها المحاسب) بدل أن يتوقف عندها
create or replace function public.approve_invoices(p_ids uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare v public.invoices; n int := 0;
begin
  for v in select * from public.invoices where id = any(p_ids) and status = 'pending' order by created_at loop
    if v.file_path is not null and v.kind <> 'none' and v.note is null and private.line_remaining(v.line_id) >= 0
       and not (private.is_own_invoice(v) and not private.has_role_in('accountant', v.section, null))
       and not (private.on_behalf_of() is not null and (v.created_by = auth.uid() or v.payer_id = auth.uid())) then
      perform private.decide_one_invoice(v.id, 'approve', null);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 3. تقييمات المشرفين سرية، ورؤيتها تُمنح بنطاق
-- ---------------------------------------------------------------------
create table public.eval_access (
  id           uuid primary key default gen_random_uuid(),
  grantee_id   uuid not null references public.profiles (id) on delete cascade,
  scope        text not null check (scope in ('all', 'section', 'stage', 'committee', 'person')),
  section      public.section,
  stage_level  public.stage_level,
  committee    public.committee,
  person_id    uuid references public.profiles (id) on delete cascade,
  granted_by   uuid references public.profiles (id),
  granted_at   timestamptz not null default now(),
  check ((scope = 'section') = (section is not null)),
  check ((scope = 'stage') = (stage_level is not null)),
  check ((scope = 'committee') = (committee is not null)),
  check ((scope = 'person') = (person_id is not null)),
  check (person_id is distinct from grantee_id)
);
alter table public.eval_access
  add constraint eval_access_unique unique nulls not distinct (grantee_id, scope, section, stage_level, committee, person_id);
create index eval_access_grantee_idx on public.eval_access (grantee_id);

create function private.audit_eval_access() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.write_audit('eval_access.give', 'eval_access', new.grantee_id::text,
      jsonb_build_object('scope', new.scope, 'section', new.section, 'stage', new.stage_level,
                         'committee', new.committee, 'person', new.person_id));
    return new;
  end if;
  perform private.write_audit('eval_access.revoke', 'eval_access', old.grantee_id::text,
    jsonb_build_object('scope', old.scope, 'section', old.section, 'stage', old.stage_level,
                       'committee', old.committee, 'person', old.person_id));
  return old;
end $$;
create trigger eval_access_audit after insert or delete on public.eval_access
  for each row execute function private.audit_eval_access();

-- من يرى تقييم مشرف وملاحظات المدير عليه
create function private.can_see_eval(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.shares_section(private.effective_uid(), target) and (
       private.has_role('top_management') or private.has_role('project_manager')
    or (private.is_internal() and exists (
          select 1 from public.eval_access a
           where a.grantee_id = private.effective_uid() and (
                a.scope = 'all'
             or (a.scope = 'person' and a.person_id = target)
             or (a.scope = 'section' and exists (select 1 from public.user_roles ur
                                                  where ur.user_id = target and (ur.section is null or ur.section = a.section)))
             or (a.scope = 'stage' and exists (select 1 from public.supervisor_profiles sp
                                                where sp.user_id = target and sp.stage_pref = a.stage_level))
             or (a.scope = 'committee' and exists (select 1 from public.supervisor_profiles sp
                                                    where sp.user_id = target and a.committee = any (sp.committees)))))))
$$;
grant execute on function private.can_see_eval(uuid) to authenticated;

alter table public.eval_access enable row level security;
create policy eval_access_read on public.eval_access for select to authenticated
  using (grantee_id = private.effective_uid() or private.is_admin());
create policy eval_access_insert on public.eval_access for insert to authenticated
  with check (private.is_real_project_manager());
create policy eval_access_delete on public.eval_access for delete to authenticated
  using (private.is_real_project_manager());
revoke all on public.eval_access from anon;
grant select, insert, delete on public.eval_access to authenticated;

drop policy supervisor_profiles_read on public.supervisor_profiles;
create policy supervisor_profiles_read on public.supervisor_profiles for select to authenticated
  using (private.can_see_eval(user_id));

-- الدليل: مرشحو قسمك فقط، والتقييم والملاحظات لمن يحق له رؤيتها
create or replace function public.supervisor_directory(p_project uuid default null)
returns table (user_id uuid, full_name text, phone text, sections text[], stage_pref public.stage_level,
               committees public.committee[], rating text, notes text, busy text)
language plpgsql stable security definer set search_path = '' as $$
declare pr public.projects;
begin
  if not private.is_internal() then
    raise exception 'غير مصرح' using errcode = 'insufficient_privilege';
  end if;
  if p_project is not null then
    select * into pr from public.projects where id = p_project;
    if not found or not private.can_view_project(p_project) then
      raise exception 'المشروع غير موجود' using errcode = 'insufficient_privilege';
    end if;
  end if;
  return query
  select p.id, p.full_name, p.phone,
         array(select distinct coalesce(ur.section::text, 'all') from public.user_roles ur
                where ur.user_id = p.id and ur.role in ('supervisor', 'committee_head', 'project_leader')),
         sp.stage_pref, coalesce(sp.committees, '{}'),
         case when private.can_see_eval(p.id) then sp.rating end,
         case when private.can_see_eval(p.id) then sp.notes end,
         (select string_agg(distinct o.name, '، ')
            from public.team_members tm join public.projects o on o.id = tm.project_id
           where tm.user_id = p.id and o.status = 'active'
             and (p_project is null or o.id <> p_project)
             and (pr.id is null or (o.starts_on <= coalesce(pr.ends_on, pr.starts_on) and coalesce(o.ends_on, o.starts_on) >= pr.starts_on)))
    from public.profiles p
    left join public.supervisor_profiles sp on sp.user_id = p.id
   where private.is_team_candidate(p.id, pr.section)
     and private.shares_section(private.effective_uid(), p.id)
   order by p.full_name;
end $$;

-- ---------------------------------------------------------------------
-- 4. الأسماء والجوالات لا تظهر بين القسمين
-- ---------------------------------------------------------------------
drop policy profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (
    id = private.effective_uid()
    or (private.is_internal() and private.shares_section(private.effective_uid(), id))
  );

-- ---------------------------------------------------------------------
-- 5. صور الفواتير
-- ---------------------------------------------------------------------
drop policy project_files_read on storage.objects;
create policy project_files_read on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and (
        ((storage.foldername(name))[1] = 'projects'
          and (storage.foldername(name))[3] is distinct from 'invoices'
          and private.can_view_project(private.try_uuid((storage.foldername(name))[2])))
     or ((storage.foldername(name))[1] = 'proposals'
          and private.can_view_proposal(private.try_uuid((storage.foldername(name))[2])))));

create function private.can_view_invoice_file(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.invoices v
     where v.file_path = p_path and (
          v.created_by = private.effective_uid() or v.payer_id = private.effective_uid()
       or private.can_spend_line(v.line_id)
       or private.can_edit_project(v.project_id)
       or private.can_view_finance(v.section)
       or private.can_approve_invoice(v.project_id, v.created_by)))
$$;
grant execute on function private.can_view_invoice_file(text) to authenticated;

create policy invoice_files_read on storage.objects for select to authenticated
  using (bucket_id = 'project-files'
    and (storage.foldername(name))[1] = 'projects' and (storage.foldername(name))[3] = 'invoices'
    and private.can_view_invoice_file(name));
