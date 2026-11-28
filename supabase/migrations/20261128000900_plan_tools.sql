-- =====================================================================
-- منظومة عنان — المرحلة 4 (ب ٢): أدوات الخطط
-- 1) سياق الخطة: أهداف بطاقة المشروع وعدد الفريق، لمن يرى المشروع
--    (أعضاء اللجان لا يقرؤون المقترح نفسه).
-- 2) نسخ عناصر خطة: من مشروع سابق، أو من لقاء إلى لقاء في نفس المشروع.
-- =====================================================================

create function public.plan_context(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pr public.projects; v_goals text; v_team int;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_view_project(p_project) then
    raise exception 'لا تملك صلاحية على هذا المشروع' using errcode = 'insufficient_privilege';
  end if;
  select p.goals into v_goals from public.proposals p where p.id = pr.proposal_id;
  select count(distinct tm.user_id) into v_team from public.team_members tm where tm.project_id = p_project;
  return jsonb_build_object('goals', coalesce(v_goals, ''), 'team', coalesce(v_team, 0) + 1,
                            'participants', coalesce(pr.target_count, 0));
end $$;

-- نسخ عناصر إلى جزء في هذا المشروع. المصدر: عناصر نفس اللجنة والجزء
-- من أي مشروع يراه الناسخ. p_meeting: اللقاء الذي تُربط به النسخ (أو بدون).
create function public.copy_plan_items(p_project uuid, p_committee public.committee, p_part text,
                                       p_items uuid[], p_meeting uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare v_sort int; v_n int := 0; it public.committee_plan_items;
begin
  perform private.plan_editable(p_project, p_committee, p_part);
  if coalesce(array_length(p_items, 1), 0) = 0 or array_length(p_items, 1) > 50 then
    raise exception 'اختر من عنصر إلى خمسين عنصراً' using errcode = 'check_violation';
  end if;
  if p_meeting is not null and not exists (select 1 from public.meetings m where m.id = p_meeting and m.project_id = p_project) then
    raise exception 'اللقاء ليس من هذا المشروع' using errcode = 'check_violation';
  end if;
  select coalesce(max(sort), 0) into v_sort from public.committee_plan_items
   where project_id = p_project and committee = p_committee and part = p_part;
  for it in
    select i.* from public.committee_plan_items i
     where i.id = any (p_items) order by i.project_id, i.sort
  loop
    if it.committee <> p_committee or it.part <> p_part or not private.can_view_project(it.project_id) then
      raise exception 'عنصر لا يمكن نسخه' using errcode = 'insufficient_privilege';
    end if;
    v_sort := v_sort + 1;
    insert into public.committee_plan_items (project_id, committee, part, meeting_id, title, data, sort, created_by)
    values (p_project, p_committee, p_part, p_meeting, it.title, it.data, v_sort, private.effective_uid());
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'العناصر غير موجودة' using errcode = 'check_violation'; end if;
  update public.committee_plan_parts set status = 'draft'
   where project_id = p_project and committee = p_committee and part = p_part and status = 'returned';
  return v_n;
end $$;

revoke execute on function public.plan_context(uuid) from public, anon;
revoke execute on function public.copy_plan_items(uuid, public.committee, text, uuid[], uuid) from public, anon;
grant execute on function public.plan_context(uuid) to authenticated;
grant execute on function public.copy_plan_items(uuid, public.committee, text, uuid[], uuid) to authenticated;
