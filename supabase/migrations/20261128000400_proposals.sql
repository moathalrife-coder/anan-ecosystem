-- =====================================================================
-- منظومة عنان — المرحلة 2 (المقترح والاعتماد)
-- المقترح وسلسلة اعتماده، والتعميد وإنشاء المشروع، ومتطلبات كل مشروع
-- منسوخة من القوالب، وطلب الانتقال بين المراحل والاستثناء، والإشعارات.
--
-- السلسلة: كاتب المقترح ← قائد المرحلة ← مدير المشاريع ← الإدارة العليا
--          ← يعمّده مدير المشاريع. مقترح قائد المرحلة يبدأ من مدير المشاريع،
--          ومقترح مدير المشاريع يذهب للإدارة العليا مباشرة.
-- كل قرار يُكتب في approvals (للإضافة فقط) وفي سجل التدقيق.
-- =====================================================================

create type public.proposal_status as enum ('draft', 'submitted', 'returned', 'rejected', 'commissioned');
create type public.proposal_step as enum ('stage_leader', 'project_manager', 'top_management', 'commission');

-- ---------------------------------------------------------------------
-- الإشعارات داخل المنظومة
-- ---------------------------------------------------------------------
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null,
  title       text not null,
  body        text,
  href        text,
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create function private.notify(p_user uuid, p_kind text, p_title text, p_body text, p_href text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, href)
  select p_user, p_kind, p_title, p_body, p_href
   where p_user is not null and private.is_active_user(p_user)
$$;

-- إشعار كل من يحمل دوراً في نطاق قسم/مرحلة (عدا من نفّذ الفعل)
create function private.notify_role(r public.app_role, s public.section, l public.stage_level,
                                    p_kind text, p_title text, p_body text, p_href text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, href)
  select distinct ur.user_id, p_kind, p_title, p_body, p_href
    from public.user_roles ur
   where ur.role = r
     and (ur.section is null or ur.section = s)
     and (ur.stage_level is null or l is null or ur.stage_level = l)
     and ur.user_id is distinct from private.effective_uid()
     and private.is_active_user(ur.user_id)
$$;

-- ---------------------------------------------------------------------
-- المقترحات
-- ---------------------------------------------------------------------
create table public.proposals (
  id                  uuid primary key default gen_random_uuid(),
  section             public.section not null,
  stage_level         public.stage_level not null,
  type_id             uuid references public.project_types (id),
  name                text not null check (length(btrim(name)) > 1),
  starts_on           date,
  ends_on             date,
  meetings_count      int check (meetings_count between 0 and 200),
  target_count        int check (target_count between 0 and 5000),
  weekly_assignments  boolean not null default false,
  idea                text,
  goals               text,
  -- [{name, group: committee|type|general, note, amount}]
  budget              jsonb not null default '[]'::jsonb check (jsonb_typeof(budget) = 'array'),
  attachments         jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  status              public.proposal_status not null default 'draft',
  step                public.proposal_step,  -- الخطوة الحالية، أو التي أُعيد منها
  author_id           uuid not null references public.profiles (id),
  project_id          uuid unique,
  submitted_at        timestamptz,
  decided_at          timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create index proposals_author_idx on public.proposals (author_id);
create index proposals_scope_idx on public.proposals (section, stage_level, status);

-- مجموع الميزانية التقديرية
create function public.proposal_total(b jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select coalesce(sum(nullif(x->>'amount', '')::numeric), 0) from jsonb_array_elements(b) x
$$;

-- من يكتب المقترحات: كل الأدوار الميدانية والإدارة
create function private.can_write_proposal() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active_user(private.effective_uid()) and exists (
    select 1 from public.user_roles ur
     where ur.user_id = private.effective_uid()
       and ur.role in ('top_management', 'project_manager', 'stage_leader', 'project_leader', 'committee_head', 'supervisor'))
$$;

-- من يرى المقترح: كاتبه، والإدارة في القسم، وقائد المرحلة في نطاقه بعد رفعه
create function private.can_view_proposal(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.proposals p
     where p.id = pid and (
          p.author_id = private.effective_uid()
       or (p.status <> 'draft' and (
               private.is_admin_in(p.section)
            or private.has_role_in('stage_leader', p.section, p.stage_level)))
     ))
$$;

-- هل يملك المستخدم قرار الخطوة الحالية؟
create function private.can_decide_step(st public.proposal_step, s public.section, l public.stage_level)
returns boolean language sql stable security definer set search_path = '' as $$
  select case st
    when 'stage_leader' then private.has_role_in('stage_leader', s, l)
    when 'project_manager' then private.has_role_in('project_manager', s, null)
    when 'top_management' then private.has_role_in('top_management', s, null)
    when 'commission' then private.has_role_in('project_manager', s, null)
  end
$$;

create function private.proposal_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.author_id := private.effective_uid();
    new.status := 'draft';
    new.step := null;
    new.project_id := null;
  else
    -- الحقول الإجرائية لا تُكتب من العميل؛ تتغير عبر دوال القرار فقط
    if current_setting('anan.proposal_rpc', true) is distinct from 'on' then
      new.author_id := old.author_id;
      new.status := old.status;
      new.step := old.step;
      new.project_id := old.project_id;
      new.submitted_at := old.submitted_at;
      new.decided_at := old.decided_at;
      new.section := case when old.status = 'draft' then new.section else old.section end;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger proposals_before_write before insert or update on public.proposals
  for each row execute function private.proposal_before_write();

-- ---------------------------------------------------------------------
-- سجل القرارات (للإضافة فقط) — للمقترحات وطلبات الانتقال
-- ---------------------------------------------------------------------
create table public.approvals (
  id               bigint generated always as identity primary key,
  entity           text not null check (entity in ('proposal', 'phase_transition')),
  entity_id        uuid not null,
  project_id       uuid,
  section          public.section not null,
  step             text not null,
  actor_id         uuid,
  on_behalf_of     uuid,
  decision         text not null check (decision in ('submit', 'approve', 'return', 'reject', 'commission', 'request')),
  card_decision    text,
  budget_decision  text,
  card_note        text,
  budget_note      text,
  note             text,
  at               timestamptz not null default now()
);
create index approvals_entity_idx on public.approvals (entity, entity_id, at);
create trigger approvals_no_update before update or delete on public.approvals
  for each row execute function private.audit_log_immutable();
create trigger approvals_no_truncate before truncate on public.approvals
  for each statement execute function private.audit_log_immutable();

create function private.log_approval(
  p_entity text, p_entity_id uuid, p_project uuid, p_section public.section, p_step text, p_decision text,
  p_card text default null, p_budget text default null, p_card_note text default null,
  p_budget_note text default null, p_note text default null
) returns void language sql security definer set search_path = '' as $$
  insert into public.approvals (entity, entity_id, project_id, section, step, actor_id, on_behalf_of, decision,
                                card_decision, budget_decision, card_note, budget_note, note)
  values (p_entity, p_entity_id, p_project, p_section, p_step, auth.uid(), private.on_behalf_of(), p_decision,
          p_card, p_budget, nullif(btrim(p_card_note), ''), nullif(btrim(p_budget_note), ''), nullif(btrim(p_note), ''))
$$;

-- ---------------------------------------------------------------------
-- المشروع: حقول البطاقة الأساسية تُنقل من المقترح عند التعميد
-- ---------------------------------------------------------------------
alter table public.projects
  add column proposal_id uuid unique references public.proposals (id),
  add column target_count int,
  add column meetings_count int,
  add column weekly_assignments boolean not null default false;
alter table public.proposals add constraint proposals_project_fk foreign key (project_id) references public.projects (id);

-- ---------------------------------------------------------------------
-- متطلبات كل مشروع (نسخة من القوالب عند التعميد)
-- ---------------------------------------------------------------------
create table public.project_requirements (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete cascade,
  section         public.section not null,
  phase           smallint not null check (phase between 1 and 6),
  template_id     uuid references public.phase_requirement_templates (id) on delete set null,
  title           text not null check (length(btrim(title)) > 2),
  description     text,
  mode            text not null check (mode in ('auto', 'manual')),
  auto_event      text,
  owner_label     text not null,
  sort            int not null default 0,
  done_at         timestamptz,
  done_by         uuid references public.profiles (id),
  proof_note      text,
  proof_path      text,
  exception_note  text,
  exception_by    uuid references public.profiles (id),
  exception_at    timestamptz,
  created_at      timestamptz not null default now(),
  check ((mode = 'auto') = (auto_event is not null))
);
create index project_requirements_idx on public.project_requirements (project_id, phase, sort);
create trigger project_requirements_section before insert or update on public.project_requirements
  for each row execute function private.team_member_section();

-- حدث في المنظومة يُكمل متطلباته التلقائية في مشروع
create function private.fire_event(p_project uuid, p_event text) returns void
language sql security definer set search_path = '' as $$
  update public.project_requirements
     set done_at = now(), done_by = private.effective_uid()
   where project_id = p_project and mode = 'auto' and auto_event = p_event and done_at is null
$$;

-- ---------------------------------------------------------------------
-- طلبات الانتقال بين المراحل
-- ---------------------------------------------------------------------
create table public.phase_transitions (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete cascade,
  section        public.section not null,
  from_phase     smallint not null check (from_phase between 1 and 6),
  to_phase       smallint not null check (to_phase between 1 and 6 and to_phase = from_phase + 1),
  requested_by   uuid references public.profiles (id),
  note           text,
  -- [{requirement_id, title, reason}]
  exceptions     jsonb not null default '[]'::jsonb check (jsonb_typeof(exceptions) = 'array'),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'returned')),
  decided_by     uuid references public.profiles (id),
  decision_note  text,
  decided_at     timestamptz,
  created_at     timestamptz not null default now()
);
create unique index phase_transitions_one_pending on public.phase_transitions (project_id) where status = 'pending';
create trigger phase_transitions_section before insert or update on public.phase_transitions
  for each row execute function private.team_member_section();

-- =====================================================================
-- الدوال (RPC)
-- =====================================================================

-- رفع المقترح (أو إعادة رفعه بعد التعديل)
create function public.submit_proposal(p_id uuid) returns public.proposal_step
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
    v_step := 'top_management';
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

-- قرار خطوة في السلسلة: لكل من البطاقة والميزانية «اعتماد» أو «إعادة» أو «رفض»
create function public.decide_proposal(p_id uuid, p_card text, p_budget text, p_card_note text, p_budget_note text)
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
                          when 'project_manager' then 'top_management'::public.proposal_step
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

-- التعميد: ينشئ المشروع بمتطلباته ويكلّف قائد المشروع
create function public.commission_proposal(p_id uuid, p_leader uuid, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.proposals; v_project uuid; v_stage_leader uuid; v_tr uuid;
begin
  select * into p from public.proposals where id = p_id for update;
  if not found or p.status <> 'submitted' or p.step <> 'commission' then
    raise exception 'المقترح ليس جاهزاً للتعميد' using errcode = 'check_violation';
  end if;
  if not private.has_role_in('project_manager', p.section, null) then
    raise exception 'التعميد لمدير المشاريع فقط' using errcode = 'insufficient_privilege';
  end if;
  if not private.is_active_user(p_leader) or not exists (
       select 1 from public.user_roles ur
        where ur.user_id = p_leader and ur.role = 'project_leader'
          and (ur.section is null or ur.section = p.section)) then
    raise exception 'اختر قائد مشروع نشطاً يحمل دور «قائد المشروع» في هذا القسم' using errcode = 'check_violation';
  end if;

  -- قائد المرحلة: من اعتمد المقترح في خطوته، وإلا أول قائد مرحلة في النطاق
  select a.actor_id into v_stage_leader from public.approvals a
   where a.entity = 'proposal' and a.entity_id = p_id and a.step = 'stage_leader' and a.decision = 'approve'
   order by a.at desc limit 1;
  if v_stage_leader is null then
    select ur.user_id into v_stage_leader from public.user_roles ur
     where ur.role = 'stage_leader' and (ur.section is null or ur.section = p.section)
       and ur.stage_level = p.stage_level and private.is_active_user(ur.user_id)
     order by ur.created_at limit 1;
  end if;

  insert into public.projects (section, stage_level, type_id, name, status, current_phase, leader_id, stage_leader_id,
                               starts_on, ends_on, created_by, proposal_id, target_count, meetings_count, weekly_assignments)
  values (p.section, p.stage_level, p.type_id, p.name, 'active', 1, p_leader, v_stage_leader,
          p.starts_on, p.ends_on, private.effective_uid(), p.id, p.target_count, p.meetings_count, p.weekly_assignments)
  returning id into v_project;

  insert into public.project_requirements (project_id, section, phase, template_id, title, description, mode, auto_event, owner_label, sort)
  select v_project, p.section, t.phase, t.id, t.title, t.description, t.mode, t.auto_event, t.owner_label, t.sort
    from public.phase_requirement_templates t where t.active;

  perform private.fire_event(v_project, 'proposal.approved');
  perform private.fire_event(v_project, 'proposal.budget_approved');

  -- المرحلة الأولى تكتمل بالتعميد نفسه، فينتقل المشروع للتخطيط
  insert into public.phase_transitions (project_id, section, from_phase, to_phase, requested_by, note, status, decided_by, decided_at, decision_note)
  values (v_project, p.section, 1, 2, private.effective_uid(), 'انتقال تلقائي عند التعميد', 'approved', private.effective_uid(), now(), nullif(btrim(p_note), ''))
  returning id into v_tr;
  update public.projects set current_phase = 2 where id = v_project;

  perform set_config('anan.proposal_rpc', 'on', true);
  update public.proposals set status = 'commissioned', project_id = v_project, decided_at = now() where id = p_id;
  perform set_config('anan.proposal_rpc', 'off', true);

  perform private.log_approval('proposal', p_id, v_project, p.section, 'commission', 'commission', null, null, null, null, p_note);
  perform private.write_audit('approval.commission', 'projects', v_project::text,
    jsonb_build_object('name', p.name, 'proposal', p_id, 'leader', p_leader), null, p.section);

  perform private.notify(p_leader, 'project.assigned', 'كُلّفت بقيادة مشروع: ' || p.name,
    'أول مهمة: اختيار الفريق ورفعه للاعتماد.', '/projects/' || v_project);
  perform private.notify(p.author_id, 'proposal.decision', 'عُمّد مقترحك وأُطلق المشروع: ' || p.name, null, '/projects/' || v_project);
  perform private.notify(v_stage_leader, 'project.created', 'مشروع جديد في مرحلتك: ' || p.name, null, '/projects/' || v_project);
  return v_project;
end $$;

-- إثبات متطلب يدوي (بملاحظة ومرفق)
create function public.confirm_requirement(p_req uuid, p_note text, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.project_requirements;
begin
  select * into r from public.project_requirements where id = p_req for update;
  if not found or not private.can_edit_project(r.project_id) then
    raise exception 'لا تملك تعديل هذا المشروع' using errcode = 'insufficient_privilege';
  end if;
  if r.mode <> 'manual' then
    raise exception 'هذا المتطلب يكتمل تلقائياً من المنظومة' using errcode = 'check_violation';
  end if;
  if coalesce(nullif(btrim(p_path), ''), nullif(btrim(p_note), '')) is null then
    raise exception 'أرفق ما يثبت المتطلب أو اكتب ملاحظة' using errcode = 'check_violation';
  end if;
  update public.project_requirements
     set done_at = now(), done_by = private.effective_uid(),
         proof_note = nullif(btrim(p_note), ''), proof_path = nullif(btrim(p_path), '')
   where id = p_req;
  perform private.write_audit('requirement.confirm', 'project_requirements', p_req::text,
    jsonb_build_object('title', r.title, 'project', r.project_id), null, r.section);
end $$;

create function public.unconfirm_requirement(p_req uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.project_requirements;
begin
  select * into r from public.project_requirements where id = p_req for update;
  if not found or not private.can_edit_project(r.project_id) then
    raise exception 'لا تملك تعديل هذا المشروع' using errcode = 'insufficient_privilege';
  end if;
  if r.mode <> 'manual' then
    raise exception 'هذا المتطلب يكتمل تلقائياً من المنظومة' using errcode = 'check_violation';
  end if;
  update public.project_requirements set done_at = null, done_by = null, proof_note = null, proof_path = null where id = p_req;
  perform private.write_audit('requirement.unconfirm', 'project_requirements', p_req::text,
    jsonb_build_object('title', r.title, 'project', r.project_id), null, r.section);
end $$;

-- طلب الانتقال للمرحلة التالية (كل ناقص يحتاج استثناءً بسبب)
create function public.request_phase_advance(p_project uuid, p_note text, p_exceptions jsonb) returns uuid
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
  perform private.notify_role('stage_leader', pr.section, pr.stage_level, 'phase.request',
    'طلب انتقال مرحلة بانتظار قرارك: ' || pr.name, null, '/projects/' || p_project || '/stages');
  return v_id;
end $$;

-- قرار قائد المرحلة (أو مدير المشاريع) على طلب الانتقال
create function public.decide_phase_advance(p_transition uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.phase_transitions; pr public.projects; e jsonb;
begin
  select * into t from public.phase_transitions where id = p_transition for update;
  if not found or t.status <> 'pending' then
    raise exception 'الطلب ليس بانتظار قرار' using errcode = 'check_violation';
  end if;
  select * into pr from public.projects where id = t.project_id for update;
  if not (private.has_role_in('stage_leader', pr.section, pr.stage_level) or private.has_role_in('project_manager', pr.section, null)) then
    raise exception 'اعتماد الانتقال لقائد المرحلة' using errcode = 'insufficient_privilege';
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

create function public.mark_notifications_read(p_ids uuid[] default null) returns void
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now()
   where user_id = private.effective_uid() and read_at is null
     and (p_ids is null or id = any (p_ids))
$$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.notifications enable row level security;
alter table public.proposals enable row level security;
alter table public.approvals enable row level security;
alter table public.project_requirements enable row level security;
alter table public.phase_transitions enable row level security;

create policy notifications_own on public.notifications for select to authenticated
  using (user_id = private.effective_uid());

create policy proposals_read on public.proposals for select to authenticated
  using (private.can_view_proposal(id));
create policy proposals_insert on public.proposals for insert to authenticated
  with check (private.can_write_proposal()
              and (private.is_admin_in(section) or exists (
                    select 1 from public.user_roles ur
                     where ur.user_id = private.effective_uid()
                       and (ur.section is null or ur.section = proposals.section))));
create policy proposals_update on public.proposals for update to authenticated
  using (author_id = private.effective_uid() and status in ('draft', 'returned'))
  with check (author_id = private.effective_uid());
create policy proposals_delete on public.proposals for delete to authenticated
  using (author_id = private.effective_uid() and status = 'draft');

create policy approvals_read on public.approvals for select to authenticated
  using ((entity = 'proposal' and private.can_view_proposal(entity_id))
      or (project_id is not null and private.can_view_project(project_id)));

create policy project_requirements_read on public.project_requirements for select to authenticated
  using (private.can_view_project(project_id));
-- مدير المشاريع يضيف متطلباً لمشروع بعينه أو يحذفه أو يعدّل نصه
create policy project_requirements_pm on public.project_requirements for all to authenticated
  using (private.has_role_in('project_manager', section, null))
  with check (private.has_role_in('project_manager', section, null));

create policy phase_transitions_read on public.phase_transitions for select to authenticated
  using (private.can_view_project(project_id));

revoke all on public.notifications, public.proposals, public.approvals, public.project_requirements, public.phase_transitions from anon;
grant select on public.notifications to authenticated;
grant select, insert, update, delete on public.proposals to authenticated;
grant select on public.approvals to authenticated;
grant select, insert, update, delete on public.project_requirements to authenticated;
grant select on public.phase_transitions to authenticated;
revoke update, delete, truncate on public.approvals from authenticated, service_role;

revoke execute on all functions in schema private from public, anon;
grant execute on function private.notify(uuid, text, text, text, text) to service_role;
revoke execute on function private.notify(uuid, text, text, text, text) from authenticated;
revoke execute on function private.notify_role(public.app_role, public.section, public.stage_level, text, text, text, text) from authenticated;
revoke execute on function private.log_approval(text, uuid, uuid, public.section, text, text, text, text, text, text, text) from authenticated;
revoke execute on function private.fire_event(uuid, text) from authenticated;
grant execute on function private.can_write_proposal() to authenticated;
grant execute on function private.can_view_proposal(uuid) to authenticated;
grant execute on function private.can_decide_step(public.proposal_step, public.section, public.stage_level) to authenticated;
grant execute on function private.proposal_before_write() to authenticated;

revoke execute on function public.submit_proposal(uuid) from public, anon;
revoke execute on function public.decide_proposal(uuid, text, text, text, text) from public, anon;
revoke execute on function public.commission_proposal(uuid, uuid, text) from public, anon;
revoke execute on function public.confirm_requirement(uuid, text, text) from public, anon;
revoke execute on function public.unconfirm_requirement(uuid) from public, anon;
revoke execute on function public.request_phase_advance(uuid, text, jsonb) from public, anon;
revoke execute on function public.decide_phase_advance(uuid, boolean, text) from public, anon;
revoke execute on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.submit_proposal(uuid) to authenticated;
grant execute on function public.decide_proposal(uuid, text, text, text, text) to authenticated;
grant execute on function public.commission_proposal(uuid, uuid, text) to authenticated;
grant execute on function public.confirm_requirement(uuid, text, text) to authenticated;
grant execute on function public.unconfirm_requirement(uuid) to authenticated;
grant execute on function public.request_phase_advance(uuid, text, jsonb) to authenticated;
grant execute on function public.decide_phase_advance(uuid, boolean, text) to authenticated;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;
