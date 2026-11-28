-- =====================================================================
-- منظومة عنان — المرحلة 4 (ب): خطط اللجان
-- كل لجنة تكتب خطتها على أجزاء (مثل: خطة الجلسات، المستشارون). الجزء
-- المكتمل يُرفع لقائد المشروع فيعتمده أو يعيده بملاحظة، وغير المكتمل يبقى
-- عند صاحبه. عناصر كل جزء حقولها في data حسب اللجنة.
-- اكتمال كل الأجزاء لكل اللجان المفعّلة يُكمل متطلب «خطط اللجان مكتملة».
-- =====================================================================

create type public.plan_status as enum ('draft', 'submitted', 'approved', 'returned');

-- أجزاء خطة كل لجنة (الميزانية التفصيلية تأتي مع المرحلة المالية)
create function private.plan_parts(c public.committee) returns text[]
language sql immutable set search_path = '' as $$
  select case c
    when 'development' then array['course', 'sessions', 'consultants']
    when 'educational' then array['goals', 'sessions', 'observation']
    when 'events'      then array['events', 'long_comp', 'coordination']
    when 'sports'      then array['games', 'tournaments']
    when 'food'        then array['meals', 'hospitality', 'vendors']
    when 'logistics'   then array['sites', 'transport']
    when 'motivation'  then array['mechanism', 'ideas', 'prizes']
    when 'media'       then array['coverage', 'recommendations']
    when 'improvement' then array['guests', 'bookings', 'assignments', 'evaluations']
  end
$$;

create table public.committee_plan_parts (
  project_id    uuid not null references public.projects (id) on delete cascade,
  section       public.section not null,
  committee     public.committee not null,
  part          text not null,
  status        public.plan_status not null default 'draft',
  submitted_at  timestamptz,
  submitted_by  uuid references public.profiles (id),
  decided_at    timestamptz,
  decided_by    uuid references public.profiles (id),
  note          text,                -- ملاحظة الإعادة من قائد المشروع
  updated_at    timestamptz not null default now(),
  primary key (project_id, committee, part),
  check (part = any (private.plan_parts(committee)))
);
create trigger committee_plan_parts_section before insert or update on public.committee_plan_parts
  for each row execute function private.team_member_section();
create trigger committee_plan_parts_touch before update on public.committee_plan_parts
  for each row execute function private.touch_updated_at();

create table public.committee_plan_items (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  section     public.section not null,
  committee   public.committee not null,
  part        text not null,
  meeting_id  uuid references public.meetings (id) on delete set null,
  title       text not null check (length(btrim(title)) > 1),
  data        jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  sort        int not null default 0,
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (part = any (private.plan_parts(committee)))
);
create index committee_plan_items_idx on public.committee_plan_items (project_id, committee, part, sort);
create trigger committee_plan_items_section before insert or update on public.committee_plan_items
  for each row execute function private.team_member_section();
create trigger committee_plan_items_touch before update on public.committee_plan_items
  for each row execute function private.touch_updated_at();

-- من يكتب خطة لجنة: أعضاؤها، ومن يعدّل المشروع
create function private.can_write_plan(pid uuid, c public.committee) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_project(pid)
      or exists (select 1 from public.team_members tm
                  where tm.project_id = pid and tm.committee = c and tm.user_id = private.effective_uid())
$$;

-- من يرفع جزءاً: مسؤول اللجنة، ومن يعدّل المشروع
create function private.can_submit_plan(pid uuid, c public.committee) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_project(pid)
      or exists (select 1 from public.team_members tm
                  where tm.project_id = pid and tm.committee = c and tm.is_head and tm.user_id = private.effective_uid())
$$;

create function private.plan_part_row(pid uuid, c public.committee, p text) returns public.committee_plan_parts
language plpgsql security definer set search_path = '' as $$
declare r public.committee_plan_parts;
begin
  if not (p = any (private.plan_parts(c))) then
    raise exception 'جزء غير معروف في خطة اللجنة' using errcode = 'check_violation';
  end if;
  insert into public.committee_plan_parts (project_id, committee, part) values (pid, c, p) on conflict do nothing;
  select * into r from public.committee_plan_parts where project_id = pid and committee = c and part = p for update;
  return r;
end $$;

-- الجزء المرفوع أو المعتمد مقفل حتى يُعاد أو يُفتح
create function private.plan_editable(pid uuid, c public.committee, p text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.committee_plan_parts;
begin
  if not private.can_write_plan(pid, c) then
    raise exception 'كتابة خطة اللجنة لأعضائها' using errcode = 'insufficient_privilege';
  end if;
  r := private.plan_part_row(pid, c, p);
  if r.status = 'submitted' then
    raise exception 'هذا الجزء مرفوع للاعتماد، ولا يُعدّل حتى يُقرَّر فيه' using errcode = 'check_violation';
  end if;
  if r.status = 'approved' then
    raise exception 'هذا الجزء معتمد. اطلب من قائد المشروع إعادة فتحه للتعديل' using errcode = 'check_violation';
  end if;
end $$;

-- اكتمال الخطط: يُغلق مهمة «رفع خطة اللجنة» ويُكمل المتطلبات
create function private.plans_check(pid uuid, c public.committee) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_all_sub boolean; v_all_ok boolean;
begin
  select * into pr from public.projects where id = pid;
  select bool_and(exists (select 1 from public.committee_plan_parts x
                           where x.project_id = pid and x.committee = c and x.part = p and x.status in ('submitted', 'approved')))
    into v_all_sub from unnest(private.plan_parts(c)) p;
  if v_all_sub then
    perform private.complete_action(pid, 'committee.plan', c);
  end if;
  select bool_and(exists (select 1 from public.committee_plan_parts x
                           where x.project_id = pid and x.committee = c and x.part = p and x.status = 'approved'))
    into v_all_ok from unnest(private.plan_parts(c)) p;
  if v_all_ok and c = 'logistics' then
    perform private.fire_event(pid, 'logistics_plan.approved');
  end if;
  if not exists (
    select 1 from unnest(pr.active_committees) ac, unnest(private.plan_parts(ac)) p
     where not exists (select 1 from public.committee_plan_parts x
                        where x.project_id = pid and x.committee = ac and x.part = p and x.status = 'approved')) then
    perform private.fire_event(pid, 'committee_plans.complete');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- RPC
-- ---------------------------------------------------------------------
create function public.save_plan_item(p_project uuid, p_committee public.committee, p_part text, p_item uuid,
                                      p_title text, p_meeting uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_sort int;
begin
  perform private.plan_editable(p_project, p_committee, p_part);
  if length(btrim(coalesce(p_title, ''))) < 2 then
    raise exception 'اكتب عنواناً للعنصر' using errcode = 'check_violation';
  end if;
  if p_meeting is not null and not exists (select 1 from public.meetings m where m.id = p_meeting and m.project_id = p_project) then
    raise exception 'اللقاء ليس من هذا المشروع' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(coalesce(p_data, '{}'::jsonb)) <> 'object' or length(coalesce(p_data, '{}'::jsonb)::text) > 20000 then
    raise exception 'بيانات العنصر غير صالحة' using errcode = 'check_violation';
  end if;
  if p_item is null then
    select coalesce(max(sort), 0) + 1 into v_sort from public.committee_plan_items
     where project_id = p_project and committee = p_committee and part = p_part;
    insert into public.committee_plan_items (project_id, committee, part, meeting_id, title, data, sort, created_by)
    values (p_project, p_committee, p_part, p_meeting, btrim(p_title), coalesce(p_data, '{}'::jsonb), v_sort, private.effective_uid())
    returning id into v_id;
  else
    update public.committee_plan_items
       set title = btrim(p_title), meeting_id = p_meeting, data = coalesce(p_data, '{}'::jsonb)
     where id = p_item and project_id = p_project and committee = p_committee and part = p_part
    returning id into v_id;
    if v_id is null then raise exception 'العنصر غير موجود' using errcode = 'check_violation'; end if;
  end if;
  update public.committee_plan_parts set status = 'draft' where project_id = p_project and committee = p_committee and part = p_part and status = 'returned';
  return v_id;
end $$;

create function public.delete_plan_item(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare it public.committee_plan_items;
begin
  select * into it from public.committee_plan_items where id = p_item;
  if not found then raise exception 'العنصر غير موجود' using errcode = 'check_violation'; end if;
  perform private.plan_editable(it.project_id, it.committee, it.part);
  delete from public.committee_plan_items where id = p_item;
end $$;

-- رفع أجزاء مكتملة دفعة واحدة
create function public.submit_plan_parts(p_project uuid, p_committee public.committee, p_parts text[], p_note text default null)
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
  perform private.notify(pr.leader_id, 'plan.review', 'خطة لجنة بانتظار اعتمادك: ' || pr.name,
                         nullif(btrim(p_note), ''), '/projects/' || p_project || '/committees/' || p_committee);
  perform private.write_audit('plan.submit', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'committee', p_committee, 'parts', p_parts), null, pr.section);
  perform private.plans_check(p_project, p_committee);
end $$;

-- قرار قائد المشروع على جزء: اعتماد، أو إعادة بملاحظة، أو إعادة فتح جزء معتمد
create function public.decide_plan_part(p_project uuid, p_committee public.committee, p_part text, p_decision text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.projects; r public.committee_plan_parts; v_to public.plan_status; v_head uuid;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'اعتماد الخطط لقائد المشروع' using errcode = 'insufficient_privilege';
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

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.committee_plan_parts enable row level security;
alter table public.committee_plan_items enable row level security;
create policy committee_plan_parts_read on public.committee_plan_parts for select to authenticated
  using (private.can_view_project(project_id));
create policy committee_plan_items_read on public.committee_plan_items for select to authenticated
  using (private.can_view_project(project_id));

revoke all on public.committee_plan_parts, public.committee_plan_items from anon;
grant select on public.committee_plan_parts, public.committee_plan_items to authenticated;

revoke execute on all functions in schema private from public, anon;
grant execute on function private.plan_parts(public.committee) to authenticated;
grant execute on function private.can_write_plan(uuid, public.committee) to authenticated;
grant execute on function private.can_submit_plan(uuid, public.committee) to authenticated;
revoke execute on function private.plan_part_row(uuid, public.committee, text) from authenticated;
revoke execute on function private.plan_editable(uuid, public.committee, text) from authenticated;
revoke execute on function private.plans_check(uuid, public.committee) from authenticated;

revoke execute on function public.save_plan_item(uuid, public.committee, text, uuid, text, uuid, jsonb) from public, anon;
revoke execute on function public.delete_plan_item(uuid) from public, anon;
revoke execute on function public.submit_plan_parts(uuid, public.committee, text[], text) from public, anon;
revoke execute on function public.decide_plan_part(uuid, public.committee, text, text, text) from public, anon;
grant execute on function public.save_plan_item(uuid, public.committee, text, uuid, text, uuid, jsonb) to authenticated;
grant execute on function public.delete_plan_item(uuid) to authenticated;
grant execute on function public.submit_plan_parts(uuid, public.committee, text[], text) to authenticated;
grant execute on function public.decide_plan_part(uuid, public.committee, text, text, text) to authenticated;
