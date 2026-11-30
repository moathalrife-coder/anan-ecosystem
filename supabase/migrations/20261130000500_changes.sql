-- المرحلة 7 (د): سجل التغييرات، وطلبات تعديل البطاقة ونسخها.
-- كل ما تغيّر بعد اعتماد المشروع: ماذا، ولماذا، ومن قرر، ومن تأثر.
-- الموعد والمكان وتعديل البطاقة تحتاج اعتماداً: قائد المرحلة ثم مدير المشاريع (قابل للتغيير). المناقلات المعتمدة تدخل السجل تلقائياً.
-- تعديل البطاقة يُطبَّق بعد اعتماده ويُحفظ نسخة مرقّمة يمكن الرجوع لها.

-- =====================================================================
-- البطاقة: الفكرة والأهداف تنتقل للمشروع حين تُعدَّل (وإلا تُقرأ من المقترح)
-- =====================================================================
alter table public.projects add column idea text, add column goals text;

-- البطاقة كما هي الآن
create function private.card_snapshot(pid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', p.name,
    'starts_on', coalesce(p.starts_on, pr.starts_on),
    'ends_on', coalesce(p.ends_on, pr.ends_on),
    'meetings_count', coalesce(p.meetings_count, pr.meetings_count),
    'target_count', coalesce(p.target_count, pr.target_count),
    'weekly', coalesce(p.weekly_assignments, false),
    'idea', nullif(btrim(coalesce(p.idea, pr.idea, '')), ''),
    'goals', nullif(btrim(coalesce(p.goals, pr.goals, '')), ''))
    from public.projects p left join public.proposals pr on pr.id = p.proposal_id
   where p.id = pid
$$;

create function private.card_label(k text) returns text
language sql immutable set search_path = '' as $$
  select case k
    when 'name' then 'الاسم' when 'starts_on' then 'البداية' when 'ends_on' then 'النهاية'
    when 'meetings_count' then 'عدد اللقاءات' when 'target_count' then 'العدد المستهدف'
    when 'weekly' then 'تكليفات أسبوعية' when 'idea' then 'الفكرة' when 'goals' then 'الأهداف' end
$$;

create function private.card_text(k text, v jsonb) returns text
language sql immutable set search_path = '' as $$
  select private.card_label(k) || ': ' || case
    when v is null or v = 'null'::jsonb then 'غير محدد'
    when k = 'weekly' then case when v = 'true'::jsonb then 'نعم' else 'لا' end
    else v #>> '{}' end
$$;

-- =====================================================================
-- الجداول
-- =====================================================================
create table public.project_changes (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  section       public.section not null,
  kind          text not null check (kind in ('date', 'budget', 'team', 'place', 'count', 'program', 'other', 'card')),
  title         text not null check (length(btrim(title)) between 2 and 120),
  before_text   text check (before_text is null or length(before_text) <= 4000),
  after_text    text check (after_text is null or length(after_text) <= 4000),
  reason        text not null check (length(btrim(reason)) between 3 and 500),
  affected      text[] not null default '{}',
  status        text not null check (status in ('recorded', 'pending', 'approved', 'rejected', 'cancelled')),
  payload       jsonb,
  step          text check (step in ('stage', 'pm')),
  stage_by      uuid references public.profiles (id),
  stage_at      timestamptz,
  version       int,
  move_id       uuid unique references public.budget_moves (id) on delete cascade,
  requested_by  uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  decided_by    uuid references public.profiles (id),
  decided_at    timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 500)
);
create index project_changes_project_idx on public.project_changes (project_id, created_at desc);
create unique index project_changes_card_pending on public.project_changes (project_id) where kind = 'card' and status = 'pending';
create trigger project_changes_section before insert or update on public.project_changes
  for each row execute function private.team_member_section();

create table public.project_card_versions (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  section     public.section not null,
  n           int not null check (n > 0),
  data        jsonb not null,
  change_id   uuid references public.project_changes (id) on delete set null,
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  unique (project_id, n)
);
create trigger project_card_versions_section before insert or update on public.project_card_versions
  for each row execute function private.team_member_section();

-- =====================================================================
-- الاعتماد والإشعار
-- =====================================================================
create or replace function private.rule_options(k text) returns text[]
language sql immutable set search_path = '' as $$
  select case k
    when 'proposal_chain'   then array['full', 'skip_top']
    when 'team_approval'    then array['stage_then_pm', 'stage_only', 'pm_only']
    when 'phase_advance'    then array['stage_leader', 'project_manager']
    when 'plan_approval'    then array['project_leader', 'stage_leader']
    when 'move_normal'      then array['stage_leader', 'project_manager', 'project_leader']
    when 'move_emergency'   then array['project_manager', 'stage_leader', 'project_leader']
    when 'invoice_approval' then array['accountant', 'accountant_or_stage']
    when 'change_approval'  then array['stage_then_pm', 'stage_only', 'pm_only']
  end
$$;

-- أول خطوة اعتماد: قائد المرحلة، إلا إذا كانت القاعدة لمدير المشاريع فقط أو كان الطالب قائد المرحلة نفسه
create function private.change_first_step(pid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when private.rule('change_approval', p.id) = 'pm_only'
                or private.has_role_in('stage_leader', p.section, p.stage_level) then 'pm' else 'stage' end
    from public.projects p where p.id = pid
$$;

-- من يقرر الآن: مدير المشاريع في أي خطوة، وقائد المرحلة في خطوته. لا يعتمد أحد طلبه
create function private.can_decide_change(c public.project_changes) returns boolean
language sql stable security definer set search_path = '' as $$
  select c.status = 'pending' and c.requested_by is distinct from private.effective_uid() and exists (
    select 1 from public.projects p where p.id = c.project_id and (
      private.has_role_in('project_manager', p.section, null)
      or (c.step = 'stage' and private.has_role_in('stage_leader', p.section, p.stage_level))))
$$;

-- من يتأثر: لجان بعينها، أو كل الفريق، أو أولياء الأمور (يُسجَّل الآن، ويصلهم لاحقاً مع واتساب)
create function private.check_affected(a text[]) returns text[]
language plpgsql immutable set search_path = '' as $$
declare x text;
begin
  foreach x in array coalesce(a, '{}') loop
    if not (x in ('team', 'parents') or x = any (enum_range(null::public.committee)::text[])) then
      raise exception 'من يتأثر: قيمة غير معروفة' using errcode = 'check_violation';
    end if;
  end loop;
  return coalesce((select array_agg(distinct y) from unnest(a) y), '{}');
end $$;

create function private.notify_affected(c public.project_changes, p_title text) returns void
language sql security definer set search_path = '' as $$
  select private.notify(u.id, 'change.recorded', p_title, c.title, '/projects/' || c.project_id || '/changes?c=' || c.id)
    from (select distinct x.id from (
            select tm.user_id id from public.team_members tm
             where tm.project_id = c.project_id and ('team' = any (c.affected) or tm.committee::text = any (c.affected))
            union select p.leader_id from public.projects p where p.id = c.project_id
            union select c.requested_by) x
           where x.id is not null and x.id is distinct from private.effective_uid()) u
$$;

-- إشعار من يعتمد
create function private.notify_change_approvers(c public.project_changes) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_title text;
begin
  select * into pr from public.projects where id = c.project_id;
  v_title := 'تغيير بانتظار اعتمادك: ' || pr.name;
  if c.step = 'stage' and pr.stage_leader_id is not null and pr.stage_leader_id is distinct from c.requested_by then
    perform private.notify(pr.stage_leader_id, 'change.pending', v_title, c.title, '/projects/' || pr.id || '/changes?c=' || c.id);
  else
    perform private.notify_role('project_manager', pr.section, null, 'change.pending', v_title, c.title,
                                '/projects/' || pr.id || '/changes?c=' || c.id);
  end if;
end $$;

-- =====================================================================
-- تسجيل تغيير (غير البطاقة والميزانية)
-- =====================================================================
create function public.record_change(p_project uuid, p_kind text, p_title text, p_before text, p_after text,
                                     p_reason text, p_affected text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; c public.project_changes; v_need boolean;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'يسجّل التغيير قائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if pr.status <> 'active' then
    raise exception 'السجل للمشاريع الجارية' using errcode = 'check_violation';
  end if;
  if p_kind is null or p_kind not in ('date', 'team', 'place', 'count', 'program', 'other') then
    raise exception 'اختر نوع التغيير' using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_title, ''))) < 2 then raise exception 'اكتب ما الذي تغيّر' using errcode = 'check_violation'; end if;
  if length(btrim(coalesce(p_after, ''))) < 1 then raise exception 'اكتب ما صار بعد التغيير' using errcode = 'check_violation'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'اكتب السبب' using errcode = 'check_violation'; end if;
  v_need := p_kind in ('date', 'place');
  insert into public.project_changes (project_id, kind, title, before_text, after_text, reason, affected, status, step, requested_by)
  values (p_project, p_kind, left(btrim(p_title), 120), nullif(left(btrim(coalesce(p_before, '')), 1000), ''),
          left(btrim(p_after), 1000), left(btrim(p_reason), 500), private.check_affected(p_affected),
          case when v_need then 'pending' else 'recorded' end,
          case when v_need then private.change_first_step(p_project) end, private.effective_uid())
  returning * into c;
  if v_need then
    perform private.notify_change_approvers(c);
  else
    perform private.notify_affected(c, 'تغيير في ' || pr.name);
  end if;
  perform private.write_audit('change.record', 'project_changes', c.id::text,
    jsonb_build_object('project', pr.name, 'kind', p_kind, 'title', c.title, 'status', c.status), c.reason, pr.section);
  return c.id;
end $$;

-- =====================================================================
-- طلب تعديل البطاقة: تُحفظ القيم المتغيّرة فقط، ويُطبَّق بعد الاعتماد
-- =====================================================================
create function public.request_card_change(p_project uuid, p_values jsonb, p_reason text, p_affected text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; cur jsonb; nw jsonb := '{}'; k text; v jsonb; b text[] := '{}'; a text[] := '{}';
        c public.project_changes; s date; e date;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'يطلب تعديل البطاقة قائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if pr.status <> 'active' then
    raise exception 'التعديل للمشاريع الجارية' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.project_changes where project_id = p_project and kind = 'card' and status = 'pending') then
    raise exception 'يوجد طلب تعديل للبطاقة بانتظار الاعتماد' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(coalesce(p_values, 'null'::jsonb)) <> 'object' then
    raise exception 'لا تعديل' using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'اكتب سبب التعديل' using errcode = 'check_violation'; end if;
  cur := private.card_snapshot(p_project);

  for k, v in select * from jsonb_each(p_values) loop
    if private.card_label(k) is null then
      raise exception 'حقل غير معروف' using errcode = 'check_violation';
    end if;
    -- التنظيف والتحقق
    if k in ('name', 'idea', 'goals') then
      v := to_jsonb(nullif(btrim(coalesce(v #>> '{}', '')), ''));
      if k = 'name' and (v = 'null'::jsonb or length(v #>> '{}') not between 3 and 120) then
        raise exception 'اسم المشروع من 3 إلى 120 حرفاً' using errcode = 'check_violation';
      end if;
      if k = 'idea' and length(coalesce(v #>> '{}', '')) > 2000 then raise exception 'الفكرة طويلة' using errcode = 'check_violation'; end if;
      if k = 'goals' and length(coalesce(v #>> '{}', '')) > 3000 then raise exception 'الأهداف طويلة' using errcode = 'check_violation'; end if;
    elsif k in ('starts_on', 'ends_on') then
      if v is null or v = 'null'::jsonb or (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'التاريخ غير صالح' using errcode = 'check_violation';
      end if;
      v := to_jsonb(((v #>> '{}')::date)::text);
    elsif k in ('meetings_count', 'target_count') then
      if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric <> round((v #>> '{}')::numeric)
         or (v #>> '{}')::int not between 1 and (array[200, 5000])[(k = 'target_count')::int + 1] then
        raise exception '%: رقم غير صالح', private.card_label(k) using errcode = 'check_violation';
      end if;
    elsif k = 'weekly' then
      if jsonb_typeof(v) <> 'boolean' then raise exception 'قيمة غير صالحة' using errcode = 'check_violation'; end if;
    end if;
    if v is distinct from coalesce(cur -> k, 'null'::jsonb) then
      nw := nw || jsonb_build_object(k, v);
      b := b || private.card_text(k, cur -> k);
      a := a || private.card_text(k, v);
    end if;
  end loop;
  if nw = '{}'::jsonb then
    raise exception 'لم يتغير شيء في البطاقة' using errcode = 'check_violation';
  end if;
  s := coalesce(nw ->> 'starts_on', cur ->> 'starts_on')::date;
  e := coalesce(nw ->> 'ends_on', cur ->> 'ends_on')::date;
  if s is not null and e is not null and e < s then
    raise exception 'النهاية قبل البداية' using errcode = 'check_violation';
  end if;

  insert into public.project_changes (project_id, kind, title, before_text, after_text, reason, affected, status, step, payload, requested_by)
  values (p_project, 'card', 'تعديل البطاقة: ' || (select string_agg(private.card_label(x), '، ') from jsonb_object_keys(nw) x),
          array_to_string(b, E'\n'), array_to_string(a, E'\n'), left(btrim(p_reason), 500),
          private.check_affected(p_affected), 'pending', private.change_first_step(p_project), nw, private.effective_uid())
  returning * into c;
  perform private.notify_change_approvers(c);
  perform private.write_audit('change.card_request', 'project_changes', c.id::text,
    jsonb_build_object('project', pr.name, 'fields', nw), c.reason, pr.section);
  return c.id;
end $$;

-- تطبيق تعديل البطاقة وحفظ نسخة
create function private.apply_card_change(c public.project_changes) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int; p jsonb := c.payload;
begin
  if not exists (select 1 from public.project_card_versions where project_id = c.project_id) then
    insert into public.project_card_versions (project_id, n, data) values (c.project_id, 1, private.card_snapshot(c.project_id));
  end if;
  update public.projects set
    name = case when p ? 'name' then p ->> 'name' else name end,
    starts_on = case when p ? 'starts_on' then (p ->> 'starts_on')::date else starts_on end,
    ends_on = case when p ? 'ends_on' then (p ->> 'ends_on')::date else ends_on end,
    meetings_count = case when p ? 'meetings_count' then (p ->> 'meetings_count')::int else meetings_count end,
    target_count = case when p ? 'target_count' then (p ->> 'target_count')::int else target_count end,
    weekly_assignments = case when p ? 'weekly' then (p ->> 'weekly')::boolean else weekly_assignments end,
    idea = case when p ? 'idea' then coalesce(p ->> 'idea', '') else idea end,
    goals = case when p ? 'goals' then coalesce(p ->> 'goals', '') else goals end,
    updated_at = now()
   where id = c.project_id;
  select coalesce(max(n), 0) + 1 into v_n from public.project_card_versions where project_id = c.project_id;
  insert into public.project_card_versions (project_id, n, data, change_id, created_by)
  values (c.project_id, v_n, private.card_snapshot(c.project_id), c.id, c.requested_by);
  return v_n;
end $$;

-- =====================================================================
-- القرار والسحب
-- =====================================================================
create function public.decide_change(p_id uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.project_changes; pr public.projects; v_n int;
begin
  select * into c from public.project_changes where id = p_id for update;
  if not found then raise exception 'التغيير غير موجود' using errcode = 'check_violation'; end if;
  if c.status <> 'pending' then raise exception 'التغيير ليس بانتظار القرار' using errcode = 'check_violation'; end if;
  if not private.can_decide_change(c) then
    raise exception 'يعتمد التغيير قائد المرحلة ثم مدير المشاريع، ولا يعتمد أحد طلبه' using errcode = 'insufficient_privilege';
  end if;
  if not coalesce(p_approve, false) and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'اكتب سبب الرفض' using errcode = 'check_violation';
  end if;
  select * into pr from public.projects where id = c.project_id;
  -- اعتماد قائد المرحلة خطوة أولى، ثم ينتقل لمدير المشاريع
  if p_approve and c.step = 'stage' and private.rule('change_approval', pr.id) = 'stage_then_pm'
     and not private.has_role_in('project_manager', pr.section, null)
     and not exists (select 1 from public.user_roles ur where ur.user_id = c.requested_by and ur.role = 'project_manager'
                      and (ur.section is null or ur.section = pr.section)) then
    update public.project_changes set step = 'pm', stage_by = private.effective_uid(), stage_at = now(),
           decision_note = nullif(left(btrim(coalesce(p_note, '')), 500), '')
     where id = p_id returning * into c;
    perform private.notify_change_approvers(c);
    perform private.write_audit('change.stage_approve', 'project_changes', p_id::text,
      jsonb_build_object('project', pr.name, 'kind', c.kind, 'title', c.title), c.decision_note, pr.section);
    return;
  end if;
  if p_approve and c.kind = 'card' then
    if pr.status <> 'active' then raise exception 'المشروع ليس جارياً' using errcode = 'check_violation'; end if;
    v_n := private.apply_card_change(c);
  end if;
  update public.project_changes
     set status = case when p_approve then 'approved' else 'rejected' end, version = v_n,
         decided_by = private.effective_uid(), decided_at = now(),
         decision_note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 500), ''), decision_note)
   where id = p_id returning * into c;
  if p_approve then
    perform private.notify_affected(c, 'اعتُمد تغيير في ' || pr.name);
  else
    perform private.notify(c.requested_by, 'change.rejected', 'رُفض التغيير: ' || pr.name, c.title || ' · ' || c.decision_note,
                           '/projects/' || pr.id || '/changes?c=' || c.id)
     where c.requested_by is distinct from private.effective_uid();
  end if;
  perform private.write_audit(case when p_approve then 'change.approve' else 'change.reject' end, 'project_changes', p_id::text,
    jsonb_build_object('project', pr.name, 'kind', c.kind, 'title', c.title, 'version', v_n), c.decision_note, pr.section);
end $$;

create function public.cancel_change(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.project_changes;
begin
  select * into c from public.project_changes where id = p_id for update;
  if not found or not (c.requested_by = private.effective_uid() or private.can_edit_project(c.project_id)) then
    raise exception 'السحب لمن طلب التغيير' using errcode = 'insufficient_privilege';
  end if;
  if c.status <> 'pending' then raise exception 'التغيير ليس بانتظار القرار' using errcode = 'check_violation'; end if;
  update public.project_changes set status = 'cancelled', decided_by = private.effective_uid(), decided_at = now() where id = p_id;
  perform private.write_audit('change.cancel', 'project_changes', p_id::text,
    jsonb_build_object('project', c.project_id, 'title', c.title), null, c.section);
end $$;

-- =====================================================================
-- المناقلات المعتمدة تدخل السجل تلقائياً
-- =====================================================================
create function private.budget_move_to_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f public.budget_lines; t public.budget_lines;
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    select * into f from public.budget_lines where id = new.from_line;
    select * into t from public.budget_lines where id = new.to_line;
    insert into public.project_changes (project_id, kind, title, before_text, after_text, reason, affected, status,
                                        move_id, requested_by, decided_by, decided_at, decision_note)
    values (new.project_id, 'budget',
            case when f.name = 'الطوارئ' then 'مناقلة من الطوارئ' else 'مناقلة بين البنود' end || ' · ' || rtrim(to_char(new.amount, 'FM999999990.##'), '.') || ' ر.س',
            'من بند «' || f.name || '»', 'إلى بند «' || t.name || '»', new.reason,
            (select coalesce(array_agg(distinct x::text), '{}') from unnest(array[f.committee, t.committee]) x where x is not null),
            'approved', new.id, new.requested_by, new.decided_by, coalesce(new.decided_at, now()), new.decision_note)
    on conflict (move_id) do nothing;
  end if;
  return null;
end $$;
create trigger budget_moves_changes after insert or update of status on public.budget_moves
  for each row execute function private.budget_move_to_changes();

-- المناقلات المعتمدة قبل هذه النسخة
insert into public.project_changes (project_id, kind, title, before_text, after_text, reason, affected, status,
                                    move_id, requested_by, created_at, decided_by, decided_at, decision_note)
select m.project_id, 'budget',
       case when f.name = 'الطوارئ' then 'مناقلة من الطوارئ' else 'مناقلة بين البنود' end || ' · ' || rtrim(to_char(m.amount, 'FM999999990.##'), '.') || ' ر.س',
       'من بند «' || f.name || '»', 'إلى بند «' || t.name || '»', m.reason,
       (select coalesce(array_agg(distinct x::text), '{}') from unnest(array[f.committee, t.committee]) x where x is not null),
       'approved', m.id, m.requested_by, m.created_at, m.decided_by, coalesce(m.decided_at, m.created_at), m.decision_note
  from public.budget_moves m
  join public.budget_lines f on f.id = m.from_line
  join public.budget_lines t on t.id = m.to_line
 where m.status = 'approved'
on conflict (move_id) do nothing;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.project_changes enable row level security;
alter table public.project_card_versions enable row level security;
create policy project_changes_read on public.project_changes for select to authenticated
  using (private.can_view_project(project_id));
create policy project_card_versions_read on public.project_card_versions for select to authenticated
  using (private.can_view_project(project_id));
revoke all on public.project_changes, public.project_card_versions from anon;
grant select on public.project_changes, public.project_card_versions to authenticated;

revoke execute on function private.card_snapshot(uuid) from public, anon;
revoke execute on function private.card_label(text) from public, anon;
revoke execute on function private.card_text(text, jsonb) from public, anon;
revoke execute on function private.can_decide_change(public.project_changes) from public, anon;
revoke execute on function private.change_first_step(uuid) from public, anon, authenticated;
revoke execute on function private.check_affected(text[]) from public, anon;
revoke execute on function private.notify_affected(public.project_changes, text) from public, anon, authenticated;
revoke execute on function private.notify_change_approvers(public.project_changes) from public, anon, authenticated;
revoke execute on function private.apply_card_change(public.project_changes) from public, anon, authenticated;
revoke execute on function private.budget_move_to_changes() from public, anon, authenticated;
grant execute on function private.can_decide_change(public.project_changes) to authenticated;

revoke execute on function public.record_change(uuid, text, text, text, text, text, text[]) from public, anon;
revoke execute on function public.request_card_change(uuid, jsonb, text, text[]) from public, anon;
revoke execute on function public.decide_change(uuid, boolean, text) from public, anon;
revoke execute on function public.cancel_change(uuid) from public, anon;
grant execute on function public.record_change(uuid, text, text, text, text, text, text[]) to authenticated;
grant execute on function public.request_card_change(uuid, jsonb, text, text[]) to authenticated;
grant execute on function public.decide_change(uuid, boolean, text) to authenticated;
grant execute on function public.cancel_change(uuid) to authenticated;
