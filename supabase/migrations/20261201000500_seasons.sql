-- =====================================================================
-- منظومة عنان — المرحلة 8 (هـ): التقارير عبر المواسم
-- season_projects: كل مشروع جارٍ أو مغلق يراه المستخدم بأرقامه، لمقارنة المواسم
-- وتتبع البرنامج نفسه موسماً بعد موسم. نسبة الصرف لمن يرى مالية المشروع فقط.
-- past_projects صارت تُبنى منها (ونسبة الصرف فيها محمية بالشرط نفسه).
-- التقويم العام لا يحتاج جداول جديدة: يقرأ اللقاءات والاجتماعات والتقويم الدراسي بصلاحياتها.
-- =====================================================================

create function public.season_projects()
returns table (id uuid, name text, season text, section public.section, stage_level public.stage_level, type_name text,
               status text, starts_on date, ends_on date, closed_at timestamptz, participants int, target int,
               attendance numeric, spent_pct numeric, rating numeric, recs int, meetings int, held int)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.season, p.section, p.stage_level, t.name, p.status::text, p.starts_on, p.ends_on, p.closed_at,
         (select count(*)::int from public.participants x where x.project_id = p.id and x.status = 'active'),
         p.target_count,
         (select round(100.0 * count(*) filter (where a.state <> 'absent') / nullif(count(*), 0)) from public.attendance a where a.project_id = p.id),
         case when private.can_edit_project(p.id) or private.can_view_finance(p.section) then
           (select round(100.0 * coalesce((select sum(i.total) from public.invoices i where i.project_id = p.id and i.status = 'approved'), 0)
                    / nullif(sum(b.planned), 0)) from public.budget_lines b where b.project_id = p.id)
         end,
         (select round(avg((s ->> 'v')::numeric), 1) from public.project_evaluations e,
                 jsonb_each(e.scores) w, jsonb_array_elements(case when jsonb_typeof(w.value) = 'array' then w.value else '[]'::jsonb end) s
           where e.project_id = p.id and s ->> 'v' is not null),
         (select count(*)::int from public.meeting_items m where m.project_id = p.id and m.kind = 'recommendation'),
         (select count(*)::int from public.meetings g where g.project_id = p.id),
         (select count(*)::int from public.meetings g where g.project_id = p.id and g.held_at is not null)
    from public.projects p left join public.project_types t on t.id = p.type_id
   where p.status in ('active', 'closed', 'archived') and private.is_internal() and private.can_view_project(p.id)
   order by p.season desc nulls last, p.starts_on desc nulls last, p.name
$$;

create or replace function public.past_projects()
returns table (id uuid, name text, season text, section public.section, stage_level public.stage_level, type_name text,
               closed_at timestamptz, participants int, target int, attendance numeric, spent_pct numeric, rating numeric, recs int)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.season, s.section, s.stage_level, s.type_name, s.closed_at, s.participants, s.target,
         s.attendance, s.spent_pct, s.rating, s.recs
    from public.season_projects() s
   where s.status in ('closed', 'archived')
   order by s.closed_at desc nulls last, s.name
$$;

revoke execute on function public.season_projects() from public, anon;
grant execute on function public.season_projects() to authenticated;
revoke execute on function public.past_projects() from public, anon;
grant execute on function public.past_projects() to authenticated;
