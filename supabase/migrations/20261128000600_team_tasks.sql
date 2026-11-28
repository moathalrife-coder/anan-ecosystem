-- =====================================================================
-- منظومة عنان — المرحلة 3 (الفريق والمهام)
-- دليل المشرفين، واختيار فريق المشروع ولجانه واعتماده (قائد المرحلة ثم
-- مدير المشاريع)، ومحرك المهام: لكل مهمة مخرج، والتسليم، والمراجعة،
-- والإغلاق التلقائي حين يُنفَّذ الإجراء المطلوب في المنظومة.
-- =====================================================================

create type public.team_status as enum ('draft', 'stage_review', 'pm_review', 'approved', 'returned');
create type public.task_status as enum ('open', 'review', 'returned', 'done', 'cancelled');

-- ---------------------------------------------------------------------
-- حماية حقول المشروع الإجرائية من التعديل المباشر
-- (المرحلة، والقادة، والحالة، والفريق تتغير عبر دوال القاعدة فقط)
-- ---------------------------------------------------------------------
alter table public.projects
  add column team_status public.team_status not null default 'draft',
  add column active_committees public.committee[] not null
    default array['development', 'educational', 'events', 'sports', 'food', 'logistics', 'motivation', 'media']::public.committee[];

create function private.projects_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- داخل دوال القاعدة (security definer) يكون current_user مالكها، فيُسمح
  if current_user in ('authenticated', 'anon') and not private.has_role_in('project_manager', old.section, null) then
    if new.current_phase is distinct from old.current_phase
       or new.leader_id is distinct from old.leader_id
       or new.stage_leader_id is distinct from old.stage_leader_id
       or new.status is distinct from old.status
       or new.proposal_id is distinct from old.proposal_id
       or new.team_status is distinct from old.team_status
       or new.active_committees is distinct from old.active_committees then
      raise exception 'هذا الحقل يتغير عبر الاعتمادات فقط' using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end $$;
create trigger projects_guard before update on public.projects
  for each row execute function private.projects_guard();

-- سجل القرارات يشمل اعتماد الفريق
alter table public.approvals drop constraint approvals_entity_check;
alter table public.approvals add constraint approvals_entity_check
  check (entity in ('proposal', 'phase_transition', 'team'));

-- ---------------------------------------------------------------------
-- دليل المشرفين
-- ---------------------------------------------------------------------
create table public.supervisor_profiles (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  stage_pref  public.stage_level,                    -- فارغ = كل المراحل
  committees  public.committee[] not null default '{}',  -- اللجان المفضلة
  rating      text check (rating in ('أ', 'ب', 'ج', 'د')),
  notes       text,
  updated_by  uuid references public.profiles (id),
  updated_at  timestamptz not null default now()
);
create trigger supervisor_profiles_touch before update on public.supervisor_profiles
  for each row execute function private.touch_updated_at();

create function private.audit_supervisor_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.write_audit('supervisor.profile', 'supervisor_profiles', new.user_id::text,
    jsonb_build_object('stage_pref', new.stage_pref, 'committees', new.committees, 'rating', new.rating), null, null);
  return new;
end $$;
create trigger supervisor_profiles_audit after insert or update on public.supervisor_profiles
  for each row execute function private.audit_supervisor_profile();

-- من يدخل في الدليل: المشرفون ومسؤولو اللجان وقادة المشاريع
create function private.is_team_candidate(uid uuid, s public.section) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active_user(uid) and exists (
    select 1 from public.user_roles ur
     where ur.user_id = uid and ur.role in ('supervisor', 'committee_head', 'project_leader')
       and (s is null or ur.section is null or ur.section = s))
$$;

-- الدليل مع تعارض المواعيد (للعلم فقط، لا يمنع الاختيار)
create function public.supervisor_directory(p_project uuid default null)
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
         sp.stage_pref, coalesce(sp.committees, '{}'), sp.rating, sp.notes,
         (select string_agg(distinct o.name, '، ')
            from public.team_members tm join public.projects o on o.id = tm.project_id
           where tm.user_id = p.id and o.status = 'active'
             and (p_project is null or o.id <> p_project)
             and (pr.id is null or (o.starts_on <= coalesce(pr.ends_on, pr.starts_on) and coalesce(o.ends_on, o.starts_on) >= pr.starts_on)))
    from public.profiles p
    left join public.supervisor_profiles sp on sp.user_id = p.id
   where private.is_team_candidate(p.id, pr.section)
   order by p.full_name;
end $$;

-- ---------------------------------------------------------------------
-- المهام
-- ---------------------------------------------------------------------
create table public.tasks (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects (id) on delete cascade,
  section      public.section not null,
  title        text not null check (length(btrim(title)) > 2),
  description  text,
  committee    public.committee,              -- فارغ = قيادة المشروع
  assignee_id  uuid not null references public.profiles (id),
  reviewer_id  uuid references public.profiles (id),  -- فارغ = بلا مراجعة
  -- [{type: text|pdf|image|video|link|action|check, note}]
  outputs      jsonb not null check (jsonb_typeof(outputs) = 'array' and jsonb_array_length(outputs) > 0),
  action_key   text,                           -- للإجراء في المنظومة
  due_on       date,
  status       public.task_status not null default 'open',
  source       text not null default 'manual' check (source in ('manual', 'system')),
  created_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  done_at      timestamptz,
  done_by      uuid references public.profiles (id)
);
create index tasks_project_idx on public.tasks (project_id, status);
create index tasks_assignee_idx on public.tasks (assignee_id, status);
create trigger tasks_section before insert or update on public.tasks
  for each row execute function private.team_member_section();
create trigger tasks_touch before update on public.tasks
  for each row execute function private.touch_updated_at();

create table public.task_deliveries (
  id             uuid primary key default gen_random_uuid(),
  task_id        uuid not null references public.tasks (id) on delete cascade,
  project_id     uuid not null references public.projects (id) on delete cascade,
  section        public.section not null,
  items          jsonb not null check (jsonb_typeof(items) = 'array'),  -- [{type, value, path, name}]
  delivered_by   uuid references public.profiles (id),
  delivered_at   timestamptz not null default now(),
  review_status  text not null default 'none' check (review_status in ('none', 'pending', 'accepted', 'returned')),
  review_note    text,
  reviewed_by    uuid references public.profiles (id),
  reviewed_at    timestamptz
);
create index task_deliveries_task_idx on public.task_deliveries (task_id, delivered_at);
create trigger task_deliveries_section before insert or update on public.task_deliveries
  for each row execute function private.team_member_section();

-- صحة المخرجات: أنواع معروفة، «تأكيد فقط» و«إجراء» لا يُجمعان مع غيرهما
create function private.valid_outputs(o jsonb, act text) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(o) = 'array' and jsonb_array_length(o) between 1 and 6
     and not exists (select 1 from jsonb_array_elements(o) x
                      where x->>'type' is null or x->>'type' not in ('text', 'pdf', 'image', 'video', 'link', 'action', 'check'))
     and (select count(distinct x->>'type') from jsonb_array_elements(o) x) = jsonb_array_length(o)
     and (not exists (select 1 from jsonb_array_elements(o) x where x->>'type' in ('check', 'action')) or jsonb_array_length(o) = 1)
     and ((exists (select 1 from jsonb_array_elements(o) x where x->>'type' = 'action')) = (nullif(btrim(act), '') is not null))
$$;

-- من يدير مهام مشروع/لجنة: من يعدّل المشروع، أو مسؤول اللجنة لمهام لجنته
create function private.can_manage_tasks(pid uuid, c public.committee) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_project(pid)
      or (c is not null and exists (select 1 from public.team_members tm
                                     where tm.project_id = pid and tm.user_id = private.effective_uid()
                                       and tm.committee = c and tm.is_head))
$$;

-- من يجوز تكليفه في المشروع
create function private.can_be_assigned(pid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active_user(uid) and exists (
    select 1 from public.projects p
     where p.id = pid and (
          p.leader_id = uid or p.stage_leader_id = uid
       or exists (select 1 from public.team_members tm where tm.project_id = pid and tm.user_id = uid)
       or exists (select 1 from public.user_roles ur where ur.user_id = uid and ur.role = 'project_manager'
                    and (ur.section is null or ur.section = p.section))))
$$;

-- مهمة يُنشئها النظام (التكليفات وخطط اللجان)
create function private.system_task(p_project uuid, p_title text, p_committee public.committee, p_assignee uuid,
                                    p_action text, p_due date default null, p_desc text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_assignee is null then return null; end if;
  insert into public.tasks (project_id, title, description, committee, assignee_id, outputs, action_key, due_on, source, created_by)
  values (p_project, p_title, p_desc, p_committee, p_assignee,
          jsonb_build_array(jsonb_build_object('type', 'action')), p_action, p_due, 'system', private.effective_uid())
  returning id into v_id;
  return v_id;
end $$;

-- تنفيذ إجراء في المنظومة يُغلق مهامه المفتوحة تلقائياً
create function private.complete_action(p_project uuid, p_key text, p_committee public.committee default null)
returns void language sql security definer set search_path = '' as $$
  update public.tasks
     set status = 'done', done_at = now(), done_by = private.effective_uid()
   where project_id = p_project and action_key = p_key and status in ('open', 'returned')
     and (p_committee is null or committee = p_committee)
$$;

-- أول مهمة لقائد المشروع بعد التعميد: اختيار الفريق
create function private.project_first_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.proposal_id is not null and new.leader_id is not null then
    perform private.system_task(new.id, 'اختيار الفريق ورفعه للاعتماد', null, new.leader_id, 'team.submit',
                                (current_date + 7), 'اختر لكل لجنة مشرفيها ومسؤولها من الدليل، ثم ارفع الفريق لاعتماد قائد المرحلة.');
  end if;
  return new;
end $$;
create trigger projects_first_task after insert on public.projects
  for each row execute function private.project_first_task();

-- =====================================================================
-- الفريق: الحفظ والرفع والاعتماد
-- =====================================================================

-- حفظ تشكيل الفريق كاملاً: اللجان المفعّلة وأعضاؤها ومسؤولوها
create function public.save_team(p_project uuid, p_active public.committee[], p_members jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; m jsonb; v_pm boolean; v_old uuid[];
begin
  select * into pr from public.projects where id = p_project for update;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'لا تملك تعديل فريق هذا المشروع' using errcode = 'insufficient_privilege';
  end if;
  v_pm := private.has_role_in('project_manager', pr.section, null);
  if pr.team_status in ('stage_review', 'pm_review') then
    raise exception 'الفريق مرفوع للاعتماد، ولا يُعدّل حتى يُقرَّر فيه' using errcode = 'check_violation';
  end if;
  if pr.team_status = 'approved' and not v_pm then
    raise exception 'الفريق معتمد. التعديل بعد الاعتماد لمدير المشاريع' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(coalesce(p_members, '[]'::jsonb)) <> 'array' or coalesce(array_length(p_active, 1), 0) = 0 then
    raise exception 'فعّل لجنة واحدة على الأقل' using errcode = 'check_violation';
  end if;

  for m in select * from jsonb_array_elements(p_members) loop
    if not private.is_team_candidate((m->>'user_id')::uuid, pr.section) then
      raise exception 'أحد المختارين ليس مشرفاً نشطاً في هذا القسم' using errcode = 'check_violation';
    end if;
    if not ((m->>'committee')::public.committee = any (p_active)) then
      raise exception 'عضو في لجنة غير مفعّلة' using errcode = 'check_violation';
    end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(p_members) x where (x->>'is_head')::boolean
              group by x->>'committee' having count(*) > 1) then
    raise exception 'لكل لجنة مسؤول واحد' using errcode = 'check_violation';
  end if;

  select array_agg(distinct user_id) into v_old from public.team_members where project_id = p_project;
  delete from public.team_members where project_id = p_project;
  insert into public.team_members (project_id, user_id, committee, is_head)
  select distinct on ((x->>'user_id')::uuid, (x->>'committee')::public.committee)
         p_project, (x->>'user_id')::uuid, (x->>'committee')::public.committee, coalesce((x->>'is_head')::boolean, false)
    from jsonb_array_elements(p_members) x;

  update public.projects
     set active_committees = p_active,
         team_status = case when team_status = 'returned' then 'draft'::public.team_status else team_status end
   where id = p_project;

  -- تعديل مدير المشاريع بعد الاعتماد: من أُضيف يصله التكليف
  if pr.team_status = 'approved' then
    perform private.notify(tm.user_id, 'team.assigned', 'كُلّفت في فريق مشروع: ' || pr.name, null, '/projects/' || p_project)
       from (select distinct user_id from public.team_members where project_id = p_project
              and not (user_id = any (coalesce(v_old, '{}')))) tm;
  end if;

  perform private.write_audit('team.save', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'members', jsonb_array_length(p_members), 'committees', p_active), null, pr.section);
end $$;

-- بعد الاعتماد النهائي: إشعار التكليف لكل مشرف، ومهمة رفع الخطة لكل مسؤول لجنة
create function private.team_approved(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; r record;
begin
  select * into pr from public.projects where id = p_project;
  update public.projects set team_status = 'approved' where id = p_project;
  perform private.fire_event(p_project, 'team.approved');
  perform private.complete_action(p_project, 'team.approve');
  for r in select tm.user_id, tm.committee, tm.is_head from public.team_members tm where tm.project_id = p_project loop
    perform private.notify(r.user_id, 'team.assigned',
      'كُلّفت في مشروع ' || pr.name || case when r.is_head then ' مسؤولاً عن لجنة' else '' end, null, '/projects/' || p_project);
    if r.is_head then
      perform private.system_task(p_project, 'رفع خطة اللجنة', r.committee, r.user_id, 'committee.plan', null,
                                  'ارفع خطة لجنتك على أجزاء: المكتمل يُرفع، وغير المكتمل يبقى عندك.');
    end if;
  end loop;
end $$;

-- رفع الفريق للاعتماد
create function public.submit_team(p_project uuid, p_note text default null) returns public.team_status
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_empty int; v_nohead int; v_next public.team_status;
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
  elsif private.has_role_in('stage_leader', pr.section, pr.stage_level) then
    v_next := 'pm_review';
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

-- قرار على الفريق: قائد المرحلة ثم مدير المشاريع
create function public.decide_team(p_project uuid, p_approve boolean, p_note text) returns public.team_status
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
                 when v_step = 'stage_leader' then 'pm_review'::public.team_status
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

-- =====================================================================
-- المهام: الإنشاء والإلغاء والتسليم والمراجعة
-- =====================================================================
create function public.create_task(p_project uuid, p_title text, p_description text, p_committee public.committee,
                                   p_assignee uuid, p_due date, p_outputs jsonb, p_action_key text, p_review boolean)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_id uuid; v_reviewer uuid;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_manage_tasks(p_project, p_committee) then
    raise exception 'لا تملك إضافة مهام هنا' using errcode = 'insufficient_privilege';
  end if;
  if not private.can_be_assigned(p_project, p_assignee) then
    raise exception 'المسؤول عن المهمة يجب أن يكون من فريق المشروع أو قيادته' using errcode = 'check_violation';
  end if;
  if not private.valid_outputs(p_outputs, p_action_key) then
    raise exception 'حدد مخرج المهمة. «تأكيد فقط» و«إجراء في المنظومة» لا يُجمعان مع غيرهما' using errcode = 'check_violation';
  end if;
  if p_review and not exists (select 1 from jsonb_array_elements(p_outputs) x where x->>'type' = 'action') then
    v_reviewer := case when pr.leader_id is null or pr.leader_id = p_assignee
                       then coalesce(pr.stage_leader_id, private.effective_uid()) else pr.leader_id end;
    if v_reviewer = p_assignee then v_reviewer := private.effective_uid(); end if;
  end if;

  insert into public.tasks (project_id, title, description, committee, assignee_id, reviewer_id, outputs, action_key, due_on, created_by)
  values (p_project, btrim(p_title), nullif(btrim(p_description), ''), p_committee, p_assignee, v_reviewer,
          p_outputs, nullif(btrim(p_action_key), ''), p_due, private.effective_uid())
  returning id into v_id;

  if p_assignee is distinct from private.effective_uid() then
    perform private.notify(p_assignee, 'task.assigned', 'مهمة جديدة: ' || btrim(p_title), pr.name, '/projects/' || p_project || '/tasks?t=' || v_id);
  end if;
  perform private.write_audit('task.create', 'tasks', v_id::text,
    jsonb_build_object('title', p_title, 'project', p_project, 'assignee', p_assignee), null, pr.section);
  return v_id;
end $$;

create function public.cancel_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tasks;
begin
  select * into t from public.tasks where id = p_task for update;
  if not found or not private.can_manage_tasks(t.project_id, t.committee) then
    raise exception 'لا تملك إلغاء هذه المهمة' using errcode = 'insufficient_privilege';
  end if;
  if t.status = 'done' then
    raise exception 'المهمة مكتملة' using errcode = 'check_violation';
  end if;
  update public.tasks set status = 'cancelled' where id = p_task;
  perform private.write_audit('task.cancel', 'tasks', p_task::text, jsonb_build_object('title', t.title, 'project', t.project_id), null, t.section);
end $$;

-- التسليم: كل مخرج مطلوب يجب أن يُسلَّم
create function public.deliver_task(p_task uuid, p_items jsonb) returns public.task_status
language plpgsql security definer set search_path = '' as $$
declare t public.tasks; o jsonb; it jsonb; v_next public.task_status; v_prefix text; v_items jsonb := '[]'::jsonb;
begin
  select * into t from public.tasks where id = p_task for update;
  if not found or not (t.assignee_id = private.effective_uid() or private.can_edit_project(t.project_id)) then
    raise exception 'التسليم لصاحب المهمة' using errcode = 'insufficient_privilege';
  end if;
  if t.status not in ('open', 'returned') then
    raise exception 'المهمة ليست مفتوحة للتسليم' using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(t.outputs) x where x->>'type' = 'action') then
    raise exception 'هذه المهمة تُغلق تلقائياً حين يُنفَّذ الإجراء المطلوب' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' then
    raise exception 'سلّم المخرج المطلوب' using errcode = 'check_violation';
  end if;

  v_prefix := 'projects/' || t.project_id || '/tasks/' || t.id || '/';
  for o in select * from jsonb_array_elements(t.outputs) loop
    select x into it from jsonb_array_elements(p_items) x where x->>'type' = o->>'type' limit 1;
    if it is null
       or (o->>'type' = 'text' and length(btrim(coalesce(it->>'value', ''))) < 2)
       or (o->>'type' = 'link' and coalesce(it->>'value', '') !~* '^https?://[^ ]+\.[^ ]+')
       or (o->>'type' in ('pdf', 'image', 'video') and (jsonb_typeof(it->'paths') <> 'array' or jsonb_array_length(it->'paths') = 0
             or exists (select 1 from jsonb_array_elements_text(it->'paths') pth where left(pth, length(v_prefix)) <> v_prefix)))
       or (o->>'type' = 'check' and coalesce((it->>'value')::text, '') <> 'confirmed') then
      raise exception 'سلّم كل المخرجات المطلوبة بشكل صحيح' using errcode = 'check_violation';
    end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object('type', o->>'type', 'value', it->'value', 'paths', it->'paths', 'names', it->'names'));
  end loop;

  v_next := case when t.reviewer_id is not null then 'review'::public.task_status else 'done'::public.task_status end;
  insert into public.task_deliveries (task_id, project_id, items, delivered_by, review_status)
  values (p_task, t.project_id, v_items, private.effective_uid(), case when v_next = 'review' then 'pending' else 'none' end);
  update public.tasks
     set status = v_next,
         done_at = case when v_next = 'done' then now() end,
         done_by = case when v_next = 'done' then private.effective_uid() end
   where id = p_task;

  if v_next = 'review' then
    perform private.notify(t.reviewer_id, 'task.review', 'مخرج بانتظار مراجعتك: ' || t.title, null,
                           '/projects/' || t.project_id || '/tasks?t=' || t.id);
  end if;
  perform private.write_audit('task.deliver', 'tasks', p_task::text, jsonb_build_object('title', t.title, 'project', t.project_id), null, t.section);
  return v_next;
end $$;

create function public.review_task(p_task uuid, p_accept boolean, p_note text) returns public.task_status
language plpgsql security definer set search_path = '' as $$
declare t public.tasks; v_next public.task_status;
begin
  select * into t from public.tasks where id = p_task for update;
  if not found or t.status <> 'review' then
    raise exception 'المهمة ليست بانتظار مراجعة' using errcode = 'check_violation';
  end if;
  if not (t.reviewer_id = private.effective_uid()
          or (private.can_edit_project(t.project_id) and t.assignee_id is distinct from private.effective_uid())) then
    raise exception 'المراجعة لمراجع المهمة' using errcode = 'insufficient_privilege';
  end if;
  if not p_accept and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'اكتب سبب الإعادة' using errcode = 'check_violation';
  end if;
  v_next := case when p_accept then 'done'::public.task_status else 'returned'::public.task_status end;
  update public.task_deliveries
     set review_status = case when p_accept then 'accepted' else 'returned' end,
         review_note = nullif(btrim(p_note), ''), reviewed_by = private.effective_uid(), reviewed_at = now()
   where id = (select d.id from public.task_deliveries d where d.task_id = p_task order by d.delivered_at desc limit 1);
  update public.tasks
     set status = v_next,
         done_at = case when p_accept then now() end,
         done_by = case when p_accept then private.effective_uid() end
   where id = p_task;
  perform private.notify(t.assignee_id, 'task.decision',
    case when p_accept then 'قُبل مخرج المهمة: ' else 'أُعيدت المهمة للتعديل: ' end || t.title,
    nullif(btrim(p_note), ''), '/projects/' || t.project_id || '/tasks?t=' || t.id);
  perform private.write_audit('task.review', 'tasks', p_task::text,
    jsonb_build_object('title', t.title, 'project', t.project_id, 'accepted', p_accept), null, t.section);
  return v_next;
end $$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.supervisor_profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.task_deliveries enable row level security;

create policy supervisor_profiles_read on public.supervisor_profiles for select to authenticated
  using (private.is_internal());
create policy supervisor_profiles_pm on public.supervisor_profiles for all to authenticated
  using (private.has_role('project_manager')) with check (private.has_role('project_manager'));

create policy tasks_read on public.tasks for select to authenticated
  using (private.can_view_project(project_id));
create policy task_deliveries_read on public.task_deliveries for select to authenticated
  using (private.can_view_project(project_id));

-- الفريق يُكتب عبر save_team؛ الكتابة المباشرة لمدير المشاريع فقط
drop policy team_write on public.team_members;
create policy team_write_pm on public.team_members for all to authenticated
  using (private.has_role_in('project_manager', section, null))
  with check (private.has_role_in('project_manager', section, null));

-- ملفات تسليم المهام: صاحب المهمة يرفع في مجلدها
create policy project_files_task_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files'
    and (storage.foldername(name))[1] = 'projects' and (storage.foldername(name))[3] = 'tasks'
    and exists (select 1 from public.tasks t
                 where t.id = private.try_uuid((storage.foldername(name))[4])
                   and t.project_id = private.try_uuid((storage.foldername(name))[2])
                   and t.assignee_id = private.effective_uid()
                   and t.status in ('open', 'returned')));

revoke all on public.supervisor_profiles, public.tasks, public.task_deliveries from anon;
grant select, insert, update on public.supervisor_profiles to authenticated;
grant select on public.tasks, public.task_deliveries to authenticated;

revoke execute on all functions in schema private from public, anon;
revoke execute on function private.system_task(uuid, text, public.committee, uuid, text, date, text) from authenticated;
revoke execute on function private.complete_action(uuid, text, public.committee) from authenticated;
revoke execute on function private.team_approved(uuid) from authenticated;
grant execute on function private.is_team_candidate(uuid, public.section) to authenticated;
grant execute on function private.valid_outputs(jsonb, text) to authenticated;
grant execute on function private.can_manage_tasks(uuid, public.committee) to authenticated;
grant execute on function private.can_be_assigned(uuid, uuid) to authenticated;

revoke execute on function public.supervisor_directory(uuid) from public, anon;
revoke execute on function public.save_team(uuid, public.committee[], jsonb) from public, anon;
revoke execute on function public.submit_team(uuid, text) from public, anon;
revoke execute on function public.decide_team(uuid, boolean, text) from public, anon;
revoke execute on function public.create_task(uuid, text, text, public.committee, uuid, date, jsonb, text, boolean) from public, anon;
revoke execute on function public.cancel_task(uuid) from public, anon;
revoke execute on function public.deliver_task(uuid, jsonb) from public, anon;
revoke execute on function public.review_task(uuid, boolean, text) from public, anon;
grant execute on function public.supervisor_directory(uuid) to authenticated;
grant execute on function public.save_team(uuid, public.committee[], jsonb) to authenticated;
grant execute on function public.submit_team(uuid, text) to authenticated;
grant execute on function public.decide_team(uuid, boolean, text) to authenticated;
grant execute on function public.create_task(uuid, text, text, public.committee, uuid, date, jsonb, text, boolean) to authenticated;
grant execute on function public.cancel_task(uuid) to authenticated;
grant execute on function public.deliver_task(uuid, jsonb) to authenticated;
grant execute on function public.review_task(uuid, boolean, text) to authenticated;
