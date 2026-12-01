-- =====================================================================
-- v0.40.0 — دفعة ما قبل الاستضافة (قرارات معاذ 2026-12-01)
--
-- 1. صفوف الفواتير (المحل والمبلغ) مثل صورها: لرافعها ودافعها، ولجنة بندها،
--    وقيادة المشروع، والمالية ومن يعتمد. ومجاميع البنود تبقى صحيحة للجميع
--    عبر دالة تحسبها في الخادم.
-- 2. الملف الصحي يُقرأ عبر دالة تسجّل في سجل التدقيق من فتحه ومتى.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. الفواتير
-- ---------------------------------------------------------------------
create function private.can_view_invoice(v public.invoices) returns boolean
language sql stable security definer set search_path = '' as $$
  select v.created_by = private.effective_uid() or v.payer_id = private.effective_uid()
      or private.can_spend_line(v.line_id)
      or private.can_edit_project(v.project_id)
      or private.can_view_finance(v.section)
      or private.can_approve_invoice(v.project_id, v.created_by)
$$;
grant execute on function private.can_view_invoice(public.invoices) to authenticated;

create or replace function private.can_view_invoice_file(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.invoices v where v.file_path = p_path and private.can_view_invoice(v))
$$;

drop policy if exists invoices_read on public.invoices;
create policy invoices_read on public.invoices for select to authenticated
  using (private.can_view_project(project_id) and private.can_view_invoice(invoices));

-- المحجوز والمصروف لكل بند، لكل من يرى المشروع (بلا تفاصيل الفواتير)
create function public.budget_line_totals(p_project uuid)
returns table (line_id uuid, reserved numeric, spent numeric)
language sql stable security definer set search_path = '' as $$
  select v.line_id,
         coalesce(sum(v.total) filter (where v.status = 'pending'), 0),
         coalesce(sum(v.total) filter (where v.status = 'approved'), 0)
    from public.invoices v
   where v.project_id = p_project and v.status in ('pending', 'approved') and private.can_view_project(p_project)
   group by v.line_id
$$;
revoke execute on function public.budget_line_totals(uuid) from public, anon;
grant execute on function public.budget_line_totals(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. الملف الصحي: القراءة تُسجَّل
-- ---------------------------------------------------------------------
create function public.project_health(p_project uuid)
returns table (participant_id uuid, condition text, allergy text, meds text, emergency text)
language plpgsql security definer set search_path = '' as $$
declare n int; pr public.projects;
begin
  return query
    select h.participant_id, h.condition, h.allergy, h.meds, h.emergency
      from public.participant_health h join public.participants p on p.id = h.participant_id
     where h.project_id = p_project and private.can_view_health(h.project_id, p.group_id);
  get diagnostics n = row_count;
  if n > 0 and not exists (
       select 1 from public.audit_log a
        where a.action = 'health.view' and a.entity_id = p_project::text
          and a.actor_id = auth.uid() and a.at > now() - interval '1 hour') then
    select * into pr from public.projects where id = p_project;
    perform private.write_audit('health.view', 'participant_health', p_project::text,
      jsonb_build_object('project', pr.name, 'records', n), null, pr.section);
  end if;
end $$;
revoke execute on function public.project_health(uuid) from public, anon;
grant execute on function public.project_health(uuid) to authenticated;

-- لا قراءة مباشرة للجدول: كل قراءة تمر بالدالة فتُسجَّل
drop policy if exists participant_health_read on public.participant_health;
