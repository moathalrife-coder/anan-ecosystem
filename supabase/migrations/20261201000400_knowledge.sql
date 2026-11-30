-- =====================================================================
-- منظومة عنان — المرحلة 8 (د): المعرفة
-- التوصيات: من محاضر الاجتماعات (المنقولة للمعرفة) ومما يضيفه القادة يدوياً،
-- مفصولة بالقسم. «استخدمها في مشروعي» ينشئ مهمة في المشروع ويُحسب للتوصية.
-- المشاريع السابقة: المغلقة التي يراها المستخدم، بأرقامها.
-- =====================================================================

create table public.knowledge_notes (
  id           uuid primary key default gen_random_uuid(),
  section      public.section not null,
  stage_level  public.stage_level,
  category     text check (category is null or length(category) <= 60),
  body         text not null check (length(btrim(body)) between 3 and 500),
  context      text check (context is null or length(context) <= 1000),
  created_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now()
);

create table public.knowledge_uses (
  rec_id      uuid not null,                 -- توصية محضر (meeting_items) أو توصية يدوية (knowledge_notes)
  project_id  uuid not null references public.projects (id) on delete cascade,
  task_id     uuid references public.tasks (id) on delete set null,
  used_by     uuid references public.profiles (id),
  used_at     timestamptz not null default now(),
  primary key (rec_id, project_id)
);
create index knowledge_uses_rec_idx on public.knowledge_uses (rec_id);

-- من يرى معرفة القسم: الداخليون الذين لهم دور فيه (أو في كل الأقسام)
create function private.in_section(s public.section) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active_user(private.effective_uid()) and exists (
    select 1 from public.user_roles ur
     where ur.user_id = private.effective_uid() and ur.role <> 'design_vendor' and (ur.section is null or ur.section = s))
$$;

create function private.can_add_knowledge(s public.section) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role_in('project_manager', s, null) or private.has_role_in('stage_leader', s, null)
      or private.has_role_in('project_leader', s, null) or private.has_role_in('top_management', s, null)
$$;

-- كل التوصيات التي يراها المستخدم
create function public.knowledge_recs()
returns table (id uuid, source text, section public.section, stage_level public.stage_level, category text, body text,
               context text, project_id uuid, project_name text, meeting_title text, author text, created_at timestamptz,
               uses int, mine boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.source, r.section, r.stage_level, r.category, r.body, r.context, r.project_id, r.project_name, r.meeting_title,
         r.author, r.created_at, (select count(*)::int from public.knowledge_uses u where u.rec_id = r.id), r.mine
    from (
      select i.id, 'meeting'::text source, p.section, p.stage_level, i.category, i.body, null::text context,
             p.id project_id, p.name project_name, m.title meeting_title, null::text author, i.created_at, false mine
        from public.meeting_items i
        join public.team_meetings m on m.id = i.meeting_id
        join public.projects p on p.id = i.project_id
       where i.kind = 'recommendation' and i.to_knowledge
      union all
      select n.id, 'note', n.section, n.stage_level, n.category, n.body, n.context, null, null, null, pf.full_name, n.created_at,
             n.created_by = private.effective_uid()
        from public.knowledge_notes n left join public.profiles pf on pf.id = n.created_by
    ) r
   where private.is_internal() and private.in_section(r.section)
   order by 13 desc, r.created_at desc
   limit 2000
$$;

create function public.add_knowledge(p_section public.section, p_stage public.stage_level, p_category text, p_body text, p_context text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_section is null or not private.can_add_knowledge(p_section) then
    raise exception 'إضافة التوصيات للقادة في القسم' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_body, ''))) < 3 then
    raise exception 'اكتب التوصية' using errcode = 'check_violation';
  end if;
  insert into public.knowledge_notes (section, stage_level, category, body, context, created_by)
  values (p_section, p_stage, nullif(left(btrim(coalesce(p_category, '')), 60), ''), left(btrim(p_body), 500),
          nullif(left(btrim(coalesce(p_context, '')), 1000), ''), private.effective_uid())
  returning id into v_id;
  perform private.write_audit('knowledge.add', 'knowledge_notes', v_id::text, jsonb_build_object('body', left(btrim(p_body), 120)), null, p_section);
  return v_id;
end $$;

create function public.remove_knowledge(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.knowledge_notes;
begin
  select * into n from public.knowledge_notes where id = p_id;
  if not found then raise exception 'التوصية غير موجودة' using errcode = 'check_violation'; end if;
  if n.created_by is distinct from private.effective_uid() and not private.has_role_in('project_manager', n.section, null) then
    raise exception 'يحذفها من أضافها أو مدير المشاريع' using errcode = 'insufficient_privilege';
  end if;
  delete from public.knowledge_uses where rec_id = p_id;
  delete from public.knowledge_notes where id = p_id;
  perform private.write_audit('knowledge.remove', 'knowledge_notes', p_id::text, jsonb_build_object('body', left(n.body, 120)), null, n.section);
end $$;

-- «استخدمها في مشروعي»: مهمة «تأكيد فقط» لقائد المشروع
create function public.use_knowledge(p_rec uuid, p_project uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_body text; v_sec public.section; v_task uuid;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'تُضاف التوصية لمشروع تقوده' using errcode = 'insufficient_privilege';
  end if;
  if pr.status not in ('proposal', 'active') then
    raise exception 'المشروع ليس جارياً' using errcode = 'check_violation';
  end if;
  select r.body, r.section into v_body, v_sec from public.knowledge_recs() r where r.id = p_rec;
  if v_body is null then raise exception 'التوصية غير موجودة' using errcode = 'check_violation'; end if;
  if v_sec <> pr.section then raise exception 'التوصية من قسم آخر' using errcode = 'check_violation'; end if;
  if exists (select 1 from public.knowledge_uses where rec_id = p_rec and project_id = p_project) then
    raise exception 'أُضيفت هذه التوصية للمشروع من قبل' using errcode = 'check_violation';
  end if;
  v_task := public.create_task(p_project, left('توصية: ' || v_body, 150), 'من قاعدة المعرفة: ' || v_body, null,
                               coalesce(pr.leader_id, private.effective_uid()), null, '[{"type":"check"}]'::jsonb, null, false);
  insert into public.knowledge_uses (rec_id, project_id, task_id, used_by) values (p_rec, p_project, v_task, private.effective_uid());
  return v_task;
end $$;

-- المشاريع السابقة: المغلقة التي يراها المستخدم
create function public.past_projects()
returns table (id uuid, name text, season text, section public.section, stage_level public.stage_level, type_name text,
               closed_at timestamptz, participants int, target int, attendance numeric, spent_pct numeric, rating numeric, recs int)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.season, p.section, p.stage_level, t.name, p.closed_at,
         (select count(*)::int from public.participants x where x.project_id = p.id and x.status = 'active'),
         p.target_count,
         (select round(100.0 * count(*) filter (where a.state <> 'absent') / nullif(count(*), 0)) from public.attendance a where a.project_id = p.id),
         (select round(100.0 * coalesce((select sum(i.total) from public.invoices i where i.project_id = p.id and i.status = 'approved'), 0)
                  / nullif(sum(b.planned), 0)) from public.budget_lines b where b.project_id = p.id),
         (select round(avg((s ->> 'v')::numeric), 1) from public.project_evaluations e,
                 jsonb_each(e.scores) w, jsonb_array_elements(case when jsonb_typeof(w.value) = 'array' then w.value else '[]'::jsonb end) s
           where e.project_id = p.id and s ->> 'v' is not null),
         (select count(*)::int from public.meeting_items m where m.project_id = p.id and m.kind = 'recommendation')
    from public.projects p left join public.project_types t on t.id = p.type_id
   where p.status in ('closed', 'archived') and private.can_view_project(p.id)
   order by p.closed_at desc nulls last, p.name
$$;

-- ---------------------------------------------------------------------
-- القراءة والصلاحيات
-- ---------------------------------------------------------------------
alter table public.knowledge_notes enable row level security;
alter table public.knowledge_uses enable row level security;
create policy knowledge_notes_read on public.knowledge_notes for select to authenticated
  using (private.is_internal() and private.in_section(section));
create policy knowledge_uses_read on public.knowledge_uses for select to authenticated using (private.is_internal());
revoke all on public.knowledge_notes, public.knowledge_uses from anon;
grant select on public.knowledge_notes, public.knowledge_uses to authenticated;

revoke execute on function private.in_section(public.section) from public, anon;
revoke execute on function private.can_add_knowledge(public.section) from public, anon;
grant execute on function private.in_section(public.section) to authenticated;
grant execute on function private.can_add_knowledge(public.section) to authenticated;

revoke execute on function public.knowledge_recs() from public, anon;
revoke execute on function public.add_knowledge(public.section, public.stage_level, text, text, text) from public, anon;
revoke execute on function public.remove_knowledge(uuid) from public, anon;
revoke execute on function public.use_knowledge(uuid, uuid) from public, anon;
revoke execute on function public.past_projects() from public, anon;
grant execute on function public.knowledge_recs() to authenticated;
grant execute on function public.add_knowledge(public.section, public.stage_level, text, text, text) to authenticated;
grant execute on function public.remove_knowledge(uuid) to authenticated;
grant execute on function public.use_knowledge(uuid, uuid) to authenticated;
grant execute on function public.past_projects() to authenticated;
