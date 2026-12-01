-- =====================================================================
-- v0.39.0 — متابعات جولة التجربة (المستودع، التصاميم، الإغلاق)
--
-- 1. إكمال التقييم الختامي كان مستحيلاً إن لم تُكتب أهداف في بطاقة المشروع.
-- 2. الحجز من المستودع عند معالجة الطلب يُبلغ مسؤول المستودع (كان يُبلغ فقط
--    إذا اختارت اللجنة المستودع عند الطلب).
-- =====================================================================

-- 1. التقييم بلا أهداف في البطاقة
create or replace function public.complete_evaluation(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; e public.project_evaluations; v_missing int; v_card boolean;
begin
  pr := private.closing_editor(p_project);
  select * into e from public.project_evaluations where project_id = p_project for update;
  v_card := length(btrim(coalesce(pr.goals, ''))) > 0;
  if not found then
    if v_card then raise exception 'ابدأ بتقييم الأهداف' using errcode = 'check_violation'; end if;
    -- البطاقة بلا أهداف: لا يلزم تقييمها
    insert into public.project_evaluations (project_id) values (p_project) returning * into e;
  end if;
  if e.status = 'complete' then raise exception 'التقييم مكتمل' using errcode = 'check_violation'; end if;
  if v_card and jsonb_array_length(e.goals) = 0
     or exists (select 1 from jsonb_array_elements(e.goals) g where g ->> 'level' is null) then
    raise exception 'حدد مستوى تحقق كل هدف' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.feedback_responses where project_id = p_project) then
    raise exception 'لم يصل أي تقييم بعد. افتح روابط التقييم وأرسلها' using errcode = 'check_violation';
  end if;
  select count(*) into v_missing from private.team_users(p_project) u
   where u <> pr.leader_id and not exists (select 1 from public.project_team_ratings r where r.project_id = p_project and r.user_id = u);
  if v_missing > 0 then
    raise exception 'بقي % من الفريق بلا تقييم', v_missing using errcode = 'check_violation';
  end if;
  -- لقطة الرأي، وإغلاق الرابطين
  update public.project_evaluations set status = 'complete', completed_by = private.effective_uid(), completed_at = now(),
         scores = private.feedback_summary(p_project), raters = (select count(*) from public.feedback_responses where project_id = p_project),
         raters_by = (select jsonb_build_object('participant', count(*) filter (where who = 'participant'),
                                                'guardian', count(*) filter (where who = 'guardian'))
                        from public.feedback_responses where project_id = p_project),
         updated_at = now() where project_id = p_project;
  update public.feedback_forms set open = false where project_id = p_project;
  -- يُحفظ آخر تقييم في ملف المشرف
  insert into public.supervisor_profiles (user_id, rating, updated_by)
  select r.user_id, r.rating, private.effective_uid() from public.project_team_ratings r where r.project_id = p_project
  on conflict (user_id) do update set rating = excluded.rating, updated_by = excluded.updated_by;
  perform private.fire_event(p_project, 'evaluation.complete');
  perform private.write_audit('evaluation.complete', 'project_evaluations', p_project::text,
    jsonb_build_object('project', pr.name, 'goals', e.goals, 'raters', e.raters), null, pr.section);
end $$;


-- 2. إشعار المستودع بكل حجز جديد
create function private.need_reserved_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'reserved' and old.status is distinct from 'reserved' then
    perform private.notify_role('warehouse_manager', null, null, 'need.reserved', 'حجز من المستودع: ' || new.title,
                                new.project_name || ' · ' || new.qty, '/needs');
  end if;
  return null;
end $$;
create trigger needs_reserved_notify after update of status on public.needs
  for each row execute function private.need_reserved_notify();
