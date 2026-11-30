-- =====================================================================
-- منظومة عنان — المرحلة 8 (ج): الأرشيف للقراءة فقط
-- سجل أحداث المشروع يُبنى تلقائياً من أقسامه: الاعتمادات، والمالية، والفريق،
-- والتغييرات، واللقاءات. المالية لمن يرى مالية المشروع فقط.
-- =====================================================================

create function public.project_timeline(p_project uuid)
returns table (at timestamptz, cat text, code text, label text, amount numeric, n int)
language plpgsql stable security definer set search_path = '' as $$
declare pr public.projects; v_fin boolean;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_view_project(p_project) then
    raise exception 'لا صلاحية' using errcode = 'insufficient_privilege';
  end if;
  v_fin := private.can_edit_project(p_project) or private.can_view_finance(pr.section);
  return query
  select x.at, x.cat, x.code, x.label, x.amount, x.n from (
    -- الاعتمادات
    select a.at, 'approvals'::text cat, 'commission'::text code, null::text label, null::numeric amount, null::int n
      from public.approvals a join public.proposals p on p.id = a.entity_id
     where a.entity = 'proposal' and a.decision = 'commission' and p.project_id = p_project
    union all
    select t.decided_at, 'approvals', 'phase', null, null, t.to_phase::int
      from public.phase_transitions t where t.project_id = p_project and t.status = 'approved'
    union all
    select e.completed_at, 'approvals', 'evaluation', null, null, null
      from public.project_evaluations e where e.project_id = p_project and e.status = 'complete'
    union all
    select r.decided_at, 'approvals', 'report', null, null, null
      from public.project_reports r where r.project_id = p_project and r.status = 'approved'
    union all
    select c.decided_at, 'approvals', case when c.kind = 'reopen' then 'reopen' else 'close' end, c.note, null, null
      from public.project_closures c where c.project_id = p_project and c.status = 'approved'
    -- الفريق
    union all
    select a.at, 'team', 'team', null, null,
           (select count(distinct m.user_id)::int from public.team_members m where m.project_id = p_project)
      from public.approvals a
     where a.entity = 'team' and a.entity_id = p_project and a.decision = 'approve' and a.step = 'project_manager'
    union all
    select tm.closed_at, 'team', 'team_meeting', tm.title, null,
           (select count(*)::int from public.meeting_items i where i.meeting_id = tm.id and i.kind = 'decision')
      from public.team_meetings tm where tm.project_id = p_project and tm.status = 'closed' and tm.closed_at is not null
    -- التغييرات
    union all
    select coalesce(ch.decided_at, ch.created_at), 'changes', 'change', ch.title, null, null
      from public.project_changes ch where ch.project_id = p_project and ch.status in ('approved', 'recorded')
    -- اللقاءات
    union all
    select m.held_at, 'meetings', 'meeting', null,
           (select round(100.0 * count(*) filter (where a.state <> 'absent') / nullif(count(*), 0))
              from public.attendance a where a.meeting_id = m.id),
           m.k::int
      from (select mm.*, row_number() over (order by mm.meeting_date, mm.start_min) k
              from public.meetings mm where mm.project_id = p_project) m
     where m.held_at is not null
    -- المالية
    union all
    select coalesce(t.answered_at, t.created_at), 'finance', 'custody', t.purpose, t.amount, null
      from public.custody_transfers t where v_fin and t.project_id = p_project and t.status = 'received'
    union all
    select bm.decided_at, 'finance', 'move', bm.reason, bm.amount, null
      from public.budget_moves bm where v_fin and bm.project_id = p_project and bm.status = 'approved'
    union all
    select s.settled_at, 'finance', 'settle', null, s.returned, null
      from public.custody_settlements s where v_fin and s.project_id = p_project
  ) x
  where x.at is not null
  order by x.at desc
  limit 500;
end $$;

revoke execute on function public.project_timeline(uuid) from public, anon;
grant execute on function public.project_timeline(uuid) to authenticated;
