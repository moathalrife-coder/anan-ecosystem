-- =====================================================================
-- منظومة عنان — المرحلة 5 (ب): سلسلة العهد والتحويلات، والمناقلات، والاسترداد، والتسوية
-- العهدة تنتقل: الخزينة (مدير المشاريع أو المحاسب) ← قائد المرحلة ← قائد المشروع أو اللجان.
-- كل تحويل يؤكده المستلم، وكل ريال يُتتبع. العهدة حساب لكل صاحب عهدة في مشروع
-- (أو بلا مشروع لعهدة المرحلة): استلم − حوّل − صرف بفواتير معتمدة − ما سُوّي.
-- =====================================================================

alter table public.invoices
  add column reimbursed_at timestamptz,
  add column reimbursed_by uuid references public.profiles (id);

create table public.custody_transfers (
  id            uuid primary key default gen_random_uuid(),
  section       public.section,
  from_id       uuid references public.profiles (id),          -- فارغ = من الخزينة
  from_project  uuid references public.projects (id) on delete cascade,
  to_id         uuid not null references public.profiles (id),
  project_id    uuid references public.projects (id) on delete cascade,  -- فارغ = عهدة المرحلة
  amount        numeric(12, 2) not null check (amount > 0 and amount <= 1000000),
  purpose       text not null check (length(btrim(purpose)) between 2 and 120),
  note          text check (note is null or length(note) <= 500),
  file_path     text,
  file_name     text,
  status        text not null default 'pending' check (status in ('pending', 'received', 'rejected', 'cancelled')),
  reply_note    text check (reply_note is null or length(reply_note) <= 500),
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  answered_at   timestamptz,
  check (from_id is distinct from to_id)
);
create index custody_transfers_to_idx on public.custody_transfers (to_id, project_id);
create index custody_transfers_from_idx on public.custody_transfers (from_id, from_project);
create index custody_transfers_project_idx on public.custody_transfers (project_id);

create table public.custody_settlements (
  id          uuid primary key default gen_random_uuid(),
  section     public.section,
  holder_id   uuid not null references public.profiles (id),
  project_id  uuid references public.projects (id) on delete cascade,
  closed      numeric(12, 2) not null,           -- رصيد العهدة لحظة التسوية
  returned    numeric(12, 2) not null default 0 check (returned >= 0),
  note        text check (note is null or length(note) <= 500),
  settled_by  uuid references public.profiles (id),
  settled_at  timestamptz not null default now()
);
create index custody_settlements_holder_idx on public.custody_settlements (holder_id, project_id);

create table public.budget_moves (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  section       public.section not null,
  from_line     uuid not null references public.budget_lines (id) on delete cascade,
  to_line       uuid not null references public.budget_lines (id) on delete cascade,
  amount        numeric(12, 2) not null check (amount > 0),
  reason        text not null check (length(btrim(reason)) between 3 and 300),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  requested_by  uuid references public.profiles (id),
  decided_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  decided_at    timestamptz,
  check (from_line <> to_line)
);
create index budget_moves_project_idx on public.budget_moves (project_id, status);
create trigger budget_moves_section before insert or update on public.budget_moves
  for each row execute function private.team_member_section();

-- ---------------------------------------------------------------------
-- الصلاحيات والحساب
-- ---------------------------------------------------------------------
-- من يرى مالية القسم كلها: المحاسب، ومدير المشاريع، والإدارة العليا، ومن مُنح «اعتماد الفواتير»
create function private.can_view_finance(s public.section) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role_in('accountant', s, null) or private.has_role_in('project_manager', s, null)
      or private.has_role_in('top_management', s, null) or private.has_grant('approve_invoices')
$$;

-- من يصدر عهدة من الخزينة ويسوّي العهد: المحاسب ومدير المشاريع
create function private.can_manage_custody(s public.section) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role_in('accountant', s, null) or private.has_role_in('project_manager', s, null)
$$;

-- رصيد عهدة (صاحبها، ومشروعها أو فارغ لعهدة المرحلة)
create function private.custody_balance(h uuid, p uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(t.amount) from public.custody_transfers t
                    where t.to_id = h and t.project_id is not distinct from p and t.status = 'received'), 0)
       - coalesce((select sum(t.amount) from public.custody_transfers t
                    where t.from_id = h and t.from_project is not distinct from p and t.status in ('pending', 'received')), 0)
       - coalesce((select sum(i.total) from public.invoices i
                    where i.created_by = h and i.pay_method = 'custody' and i.status = 'approved'
                      and case when p is null
                               then not exists (select 1 from public.custody_transfers t
                                                 where t.to_id = h and t.project_id = i.project_id and t.status = 'received')
                               else i.project_id = p end), 0)
       - coalesce((select sum(s.closed) from public.custody_settlements s
                    where s.holder_id = h and s.project_id is not distinct from p), 0)
$$;

-- حسابات العهد التي يراها المستخدم، مع أرقامها
create function public.custody_accounts(p_project uuid default null)
returns table (holder_id uuid, holder_name text, project_id uuid, project_name text, section public.section,
               received numeric, sent numeric, spent numeric, settled numeric, balance numeric,
               pending_in numeric, pending_out numeric, last_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with acc as (
    select distinct t.to_id h, t.project_id p, t.section s from public.custody_transfers t
     where t.status in ('pending', 'received') and (p_project is null or t.project_id = p_project)
  )
  select a.h, pr.full_name, a.p, pj.name, a.s,
         coalesce((select sum(t.amount) from public.custody_transfers t where t.to_id = a.h and t.project_id is not distinct from a.p and t.status = 'received'), 0),
         coalesce((select sum(t.amount) from public.custody_transfers t where t.from_id = a.h and t.from_project is not distinct from a.p and t.status = 'received'), 0),
         coalesce((select sum(i.total) from public.invoices i
                    where i.created_by = a.h and i.pay_method = 'custody' and i.status = 'approved'
                      and case when a.p is null
                               then not exists (select 1 from public.custody_transfers t
                                                 where t.to_id = a.h and t.project_id = i.project_id and t.status = 'received')
                               else i.project_id = a.p end), 0),
         coalesce((select sum(x.closed) from public.custody_settlements x where x.holder_id = a.h and x.project_id is not distinct from a.p), 0),
         private.custody_balance(a.h, a.p),
         coalesce((select sum(t.amount) from public.custody_transfers t where t.to_id = a.h and t.project_id is not distinct from a.p and t.status = 'pending'), 0),
         coalesce((select sum(t.amount) from public.custody_transfers t where t.from_id = a.h and t.from_project is not distinct from a.p and t.status = 'pending'), 0),
         greatest((select max(coalesce(t.answered_at, t.created_at)) from public.custody_transfers t
                    where (t.to_id = a.h and t.project_id is not distinct from a.p) or (t.from_id = a.h and t.from_project is not distinct from a.p)),
                  (select max(x.settled_at) from public.custody_settlements x where x.holder_id = a.h and x.project_id is not distinct from a.p))
    from acc a
    join public.profiles pr on pr.id = a.h
    left join public.projects pj on pj.id = a.p
   where a.h = private.effective_uid()
      or private.can_view_finance(a.s)
      or (a.p is not null and private.can_edit_project(a.p))
   order by pj.name nulls first, pr.full_name
$$;

-- هل في المشروع عهدة مفتوحة (رصيد غير مسوّى أو تحويل معلّق)؟
create function private.project_custody_open(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.custody_transfers t where t.project_id = pid and t.status = 'pending')
      or exists (select 1 from (select distinct t.to_id h from public.custody_transfers t
                                  where t.project_id = pid and t.status = 'received') a
                  where private.custody_balance(a.h, pid) <> 0)
$$;

-- من تُحوَّل له العهدة: قادة المراحل (لعهدة المرحلة)، أو قائد المشروع وفريقه
create function public.custody_recipients(p_project uuid default null)
returns table (user_id uuid, full_name text, label text)
language sql stable security definer set search_path = '' as $$
  select x.user_id, pr.full_name, x.label from (
    select ur.user_id, 'قائد المرحلة' || coalesce(' · ' || ur.section::text, '') || coalesce(' · ' || ur.stage_level::text, '') label, 1 o
      from public.user_roles ur
     where p_project is null and ur.role = 'stage_leader'
       and (private.has_role('accountant') or private.has_role('project_manager'))
    union all
    select p.leader_id, 'قائد المشروع', 1 from public.projects p
     where p.id = p_project and p.leader_id is not null and private.can_view_project(p_project)
    union all
    select p.stage_leader_id, 'قائد المرحلة', 0 from public.projects p
     where p.id = p_project and p.stage_leader_id is not null and private.can_view_project(p_project)
    union all
    select tm.user_id, case when tm.is_head then 'مسؤول ' else 'عضو ' end || tm.committee::text, 2 from public.team_members tm
     where tm.project_id = p_project and private.can_view_project(p_project)
  ) x join public.profiles pr on pr.id = x.user_id
  where private.is_active_user(x.user_id) and x.user_id is distinct from private.effective_uid()
  order by x.o, pr.full_name
$$;

-- ---------------------------------------------------------------------
-- التحويلات
-- ---------------------------------------------------------------------
create function public.send_custody(p_source text, p_from_project uuid, p_to uuid, p_project uuid, p_amount numeric,
                                    p_purpose text, p_note text default null, p_file_path text default null,
                                    p_file_name text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.effective_uid(); v_sec public.section; pr public.projects; v_id uuid; v_from uuid; v_fp uuid;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'اكتب المبلغ' using errcode = 'check_violation'; end if;
  if length(btrim(coalesce(p_purpose, ''))) < 2 then raise exception 'اكتب الغرض' using errcode = 'check_violation'; end if;
  if p_to is null or p_to = me then raise exception 'اختر المستلم' using errcode = 'check_violation'; end if;
  if not private.is_active_user(p_to) then raise exception 'المستلم غير نشط' using errcode = 'check_violation'; end if;

  if p_project is not null then
    select * into pr from public.projects where id = p_project;
    if not found then raise exception 'المشروع غير موجود' using errcode = 'check_violation'; end if;
    v_sec := pr.section;
    if not (p_to = pr.leader_id or p_to = pr.stage_leader_id
            or exists (select 1 from public.team_members tm where tm.project_id = p_project and tm.user_id = p_to)) then
      raise exception 'المستلم ليس من فريق المشروع' using errcode = 'check_violation';
    end if;
  else
    select ur.section into v_sec from public.user_roles ur
     where ur.user_id = p_to and ur.role in ('stage_leader', 'project_manager') order by (ur.role = 'stage_leader') desc limit 1;
    if not found then raise exception 'عهدة المرحلة لقائد مرحلة' using errcode = 'check_violation'; end if;
  end if;

  if p_source = 'org' then
    if not private.can_manage_custody(v_sec) then
      raise exception 'العهدة من الخزينة يصدرها المحاسب أو مدير المشاريع' using errcode = 'insufficient_privilege';
    end if;
    v_from := null; v_fp := null;
  elsif p_source = 'own' then
    v_from := me; v_fp := p_from_project;
    if p_project is not null and p_from_project is distinct from p_project and not private.can_edit_project(p_project) then
      raise exception 'تحوّل لفريق مشروع تقوده' using errcode = 'insufficient_privilege';
    end if;
    if private.custody_balance(me, p_from_project) < p_amount then
      raise exception 'المبلغ أكبر من المتبقي في عهدتك' using errcode = 'check_violation';
    end if;
  else
    raise exception 'مصدر غير معروف' using errcode = 'check_violation';
  end if;
  if p_file_path is not null and p_file_path not like 'custody/%' then
    raise exception 'مسار الملف غير صالح' using errcode = 'check_violation';
  end if;

  insert into public.custody_transfers (section, from_id, from_project, to_id, project_id, amount, purpose, note, file_path, file_name, created_by)
  values (v_sec, v_from, v_fp, p_to, p_project, p_amount, btrim(p_purpose), nullif(btrim(p_note), ''), p_file_path, left(p_file_name, 200), me)
  returning id into v_id;
  perform private.write_audit('custody.send', 'custody_transfers', v_id::text,
    jsonb_build_object('to', p_to, 'project', p_project, 'amount', p_amount, 'source', p_source), null, v_sec);
  perform private.notify(p_to, 'custody.new', 'عهدة بانتظار تأكيد استلامك', btrim(p_purpose) || coalesce(' · ' || pr.name, ''),
    case when p_project is null then '/finance' else '/projects/' || p_project || '/budget' end);
  return v_id;
end $$;

create function public.answer_custody(p_id uuid, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.custody_transfers;
begin
  select * into t from public.custody_transfers where id = p_id for update;
  if not found or t.to_id is distinct from private.effective_uid() then
    raise exception 'يؤكد الاستلام صاحب العهدة' using errcode = 'insufficient_privilege';
  end if;
  if t.status <> 'pending' then raise exception 'التحويل ليس بانتظار التأكيد' using errcode = 'check_violation'; end if;
  if not p_accept and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'اكتب سبب عدم الاستلام' using errcode = 'check_violation';
  end if;
  update public.custody_transfers set status = case when p_accept then 'received' else 'rejected' end,
         reply_note = nullif(btrim(p_note), ''), answered_at = now() where id = p_id;
  perform private.write_audit('custody.' || case when p_accept then 'receive' else 'reject' end, 'custody_transfers', p_id::text,
    jsonb_build_object('amount', t.amount, 'project', t.project_id), nullif(btrim(p_note), ''), t.section);
  perform private.notify(t.created_by, 'custody.answer', case when p_accept then 'استُلمت العهدة' else 'لم تُستلم العهدة' end,
    t.purpose || coalesce(' · ' || nullif(btrim(p_note), ''), ''), '/finance')
   where t.created_by is not null;
end $$;

create function public.cancel_custody(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.custody_transfers;
begin
  select * into t from public.custody_transfers where id = p_id for update;
  if not found or t.created_by is distinct from private.effective_uid() or t.status <> 'pending' then
    raise exception 'يسحب التحويل من أرسله قبل استلامه' using errcode = 'insufficient_privilege';
  end if;
  update public.custody_transfers set status = 'cancelled', answered_at = now() where id = p_id;
  perform private.write_audit('custody.cancel', 'custody_transfers', p_id::text, jsonb_build_object('amount', t.amount), null, t.section);
end $$;

-- ---------------------------------------------------------------------
-- التسوية: يسجل المحاسب ما أُعيد نقداً، ويُغلق الحساب على صفر
-- ---------------------------------------------------------------------
create function public.settle_custody(p_holder uuid, p_project uuid, p_returned numeric, p_note text default null) returns numeric
language plpgsql security definer set search_path = '' as $$
declare v_sec public.section; v_bal numeric;
begin
  select t.section into v_sec from public.custody_transfers t
   where t.to_id = p_holder and t.project_id is not distinct from p_project and t.status = 'received' limit 1;
  if not found then raise exception 'لا عهدة لتسويتها' using errcode = 'check_violation'; end if;
  if not private.can_manage_custody(v_sec) then
    raise exception 'يسوّي العهد المحاسب' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.custody_transfers t where t.status = 'pending'
              and ((t.to_id = p_holder and t.project_id is not distinct from p_project)
                or (t.from_id = p_holder and t.from_project is not distinct from p_project))) then
    raise exception 'في العهدة تحويل بانتظار التأكيد' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.invoices i where i.created_by = p_holder and i.pay_method = 'custody'
              and i.status in ('pending', 'returned') and (p_project is null or i.project_id = p_project)) then
    raise exception 'على العهدة فواتير لم يُبت فيها' using errcode = 'check_violation';
  end if;
  if p_returned is null or p_returned < 0 then raise exception 'اكتب المبلغ المُعاد' using errcode = 'check_violation'; end if;
  v_bal := private.custody_balance(p_holder, p_project);
  if p_returned <> greatest(v_bal, 0) and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'المُعاد يختلف عن الرصيد، فاكتب السبب' using errcode = 'check_violation';
  end if;
  insert into public.custody_settlements (section, holder_id, project_id, closed, returned, note, settled_by)
  values (v_sec, p_holder, p_project, v_bal, p_returned, nullif(btrim(p_note), ''), private.effective_uid());
  perform private.write_audit('custody.settle', 'custody_settlements', p_holder::text,
    jsonb_build_object('project', p_project, 'balance', v_bal, 'returned', p_returned), nullif(btrim(p_note), ''), v_sec);
  perform private.notify(p_holder, 'custody.settled', 'سُوّيت عهدتك',
    case when v_bal < 0 then 'يُصرف لك ' || abs(v_bal) || ' ر.س' else 'أُعيد ' || p_returned || ' ر.س' end, '/');
  if p_project is not null and not private.project_custody_open(p_project) then
    perform private.fire_event(p_project, 'custody.settled');
  end if;
  return v_bal;
end $$;

-- ---------------------------------------------------------------------
-- الاسترداد: ما دفعه المشرف شخصياً يُصرف له بعد اعتماد فاتورته
-- ---------------------------------------------------------------------
create function public.reimburse_invoices(p_ids uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare v public.invoices; n int := 0;
begin
  for v in select * from public.invoices where id = any(p_ids) for update loop
    if not private.can_manage_custody(v.section) then
      raise exception 'يسجل الاسترداد المحاسب' using errcode = 'insufficient_privilege';
    end if;
    if v.status = 'approved' and v.pay_method = 'personal' and v.reimbursed_at is null then
      update public.invoices set reimbursed_at = now(), reimbursed_by = private.effective_uid() where id = v.id;
      perform private.write_audit('invoice.reimburse', 'invoices', v.id::text,
        jsonb_build_object('project', v.project_id, 'total', v.total, 'payer', v.payer_id), null, v.section);
      perform private.notify(v.payer_id, 'invoice.reimbursed', 'صُرف لك مبلغ فاتورة ' || v.vendor, v.total || ' ر.س',
        '/projects/' || v.project_id || '/budget?inv=' || v.id);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- المناقلات: نقل مبلغ بين بندين بعد اعتماد الميزانية التفصيلية
-- يعتمدها قائد المرحلة، ومن «الطوارئ» يعتمدها مدير المشاريع
-- ---------------------------------------------------------------------
create function private.move_available(p_line uuid, p_skip uuid default null) returns numeric
language sql stable security definer set search_path = '' as $$
  select private.line_remaining(p_line)
       - coalesce((select sum(m.amount) from public.budget_moves m
                    where m.from_line = p_line and m.status = 'pending' and m.id is distinct from p_skip), 0)
$$;

create function private.can_decide_move(m public.budget_moves) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when (select l.name from public.budget_lines l where l.id = m.from_line) = 'الطوارئ'
      then private.has_role_in('project_manager', m.section, null)
    else private.has_role_in('project_manager', m.section, null)
      or (exists (select 1 from public.projects p where p.id = m.project_id
                   and private.has_role_in('stage_leader', p.section, p.stage_level))
          and m.requested_by is distinct from private.effective_uid())
  end
$$;

create function public.request_budget_move(p_project uuid, p_from uuid, p_to uuid, p_amount numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare f public.budget_lines; t public.budget_lines; v_id uuid; pr public.projects;
begin
  if not private.can_edit_project(p_project) then
    raise exception 'يطلب المناقلة قائد المشروع' using errcode = 'insufficient_privilege';
  end if;
  if (select b.status from public.project_budgets b where b.project_id = p_project) is distinct from 'final' then
    raise exception 'الميزانية مسودة: عدّل البنود مباشرة' using errcode = 'check_violation';
  end if;
  select * into f from public.budget_lines where id = p_from and project_id = p_project;
  select * into t from public.budget_lines where id = p_to and project_id = p_project;
  if f.id is null or t.id is null or f.id = t.id then raise exception 'اختر بندين مختلفين' using errcode = 'check_violation'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'اكتب المبلغ' using errcode = 'check_violation'; end if;
  if p_amount > private.move_available(p_from) then
    raise exception 'المبلغ أكبر من المتاح في «%»', f.name using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'اكتب السبب' using errcode = 'check_violation'; end if;
  insert into public.budget_moves (project_id, from_line, to_line, amount, reason, requested_by)
  values (p_project, p_from, p_to, p_amount, btrim(p_reason), private.effective_uid()) returning id into v_id;
  perform private.write_audit('budget.move_request', 'budget_moves', v_id::text,
    jsonb_build_object('project', p_project, 'from', f.name, 'to', t.name, 'amount', p_amount));
  select * into pr from public.projects where id = p_project;
  if f.name = 'الطوارئ' then
    perform private.notify_role('project_manager', pr.section, null, 'move.new', 'مناقلة من الطوارئ: ' || pr.name,
      f.name || ' ← ' || t.name || ' · ' || p_amount || ' ر.س', '/projects/' || p_project || '/budget');
  else
    perform private.notify(pr.stage_leader_id, 'move.new', 'مناقلة بانتظار اعتمادك: ' || pr.name,
      f.name || ' ← ' || t.name || ' · ' || p_amount || ' ر.س', '/projects/' || p_project || '/budget')
     where pr.stage_leader_id is distinct from private.effective_uid();
  end if;
  return v_id;
end $$;

create function public.decide_budget_move(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.budget_moves;
begin
  select * into m from public.budget_moves where id = p_id for update;
  if not found then raise exception 'المناقلة غير موجودة' using errcode = 'check_violation'; end if;
  if not private.can_decide_move(m) then
    raise exception 'يعتمد المناقلة قائد المرحلة، ومن الطوارئ مدير المشاريع' using errcode = 'insufficient_privilege';
  end if;
  if m.status <> 'pending' then raise exception 'المناقلة ليست بانتظار القرار' using errcode = 'check_violation'; end if;
  if not p_approve and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'اكتب سبب الرفض' using errcode = 'check_violation';
  end if;
  if p_approve then
    if m.amount > private.move_available(m.from_line, m.id) then
      raise exception 'لم يعد المبلغ متاحاً في البند' using errcode = 'check_violation';
    end if;
    update public.budget_lines set planned = planned - m.amount where id = m.from_line;
    update public.budget_lines set planned = planned + m.amount where id = m.to_line;
  end if;
  update public.budget_moves set status = case when p_approve then 'approved' else 'rejected' end,
         decision_note = nullif(btrim(p_note), ''), decided_by = private.effective_uid(), decided_at = now() where id = p_id;
  perform private.write_audit('budget.move_' || case when p_approve then 'approve' else 'reject' end, 'budget_moves', p_id::text,
    jsonb_build_object('project', m.project_id, 'amount', m.amount), nullif(btrim(p_note), ''));
  perform private.notify(m.requested_by, 'move.decision', case when p_approve then 'اعتُمدت المناقلة' else 'رُفضت المناقلة' end,
    nullif(btrim(p_note), ''), '/projects/' || m.project_id || '/budget')
   where m.requested_by is distinct from private.effective_uid();
end $$;

create function public.cancel_budget_move(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.budget_moves;
begin
  select * into m from public.budget_moves where id = p_id for update;
  if not found or m.requested_by is distinct from private.effective_uid() or m.status <> 'pending' then
    raise exception 'يسحب المناقلة من طلبها قبل القرار' using errcode = 'insufficient_privilege';
  end if;
  update public.budget_moves set status = 'cancelled', decided_at = now() where id = p_id;
  perform private.write_audit('budget.move_cancel', 'budget_moves', p_id::text, jsonb_build_object('project', m.project_id, 'amount', m.amount));
end $$;

-- إيصالات التحويل: custody/<uuid>/...
create policy custody_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'custody'
    and (private.has_role('accountant') or private.has_role('project_manager') or private.has_role('stage_leader')
         or private.has_role('project_leader') or exists (select 1 from public.custody_transfers t where t.to_id = private.effective_uid())));
create policy custody_files_read on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'custody'
    and exists (select 1 from public.custody_transfers t where t.file_path = name
                 and (t.to_id = private.effective_uid() or t.from_id = private.effective_uid() or t.created_by = private.effective_uid()
                      or private.can_view_finance(t.section) or (t.project_id is not null and private.can_edit_project(t.project_id)))));

alter table public.custody_transfers enable row level security;
alter table public.custody_settlements enable row level security;
alter table public.budget_moves enable row level security;
create policy custody_transfers_read on public.custody_transfers for select to authenticated using (
  to_id = private.effective_uid() or from_id = private.effective_uid() or created_by = private.effective_uid()
  or private.can_view_finance(section) or (project_id is not null and private.can_edit_project(project_id)));
create policy custody_settlements_read on public.custody_settlements for select to authenticated using (
  holder_id = private.effective_uid() or private.can_view_finance(section) or (project_id is not null and private.can_edit_project(project_id)));
create policy budget_moves_read on public.budget_moves for select to authenticated using (private.can_view_project(project_id));

revoke all on public.custody_transfers, public.custody_settlements, public.budget_moves from anon;
grant select on public.custody_transfers, public.custody_settlements, public.budget_moves to authenticated;

revoke execute on all functions in schema private from public, anon;
revoke execute on function private.custody_balance(uuid, uuid) from authenticated;
revoke execute on function private.project_custody_open(uuid) from authenticated;
grant execute on function private.can_view_finance(public.section) to authenticated;
grant execute on function private.can_manage_custody(public.section) to authenticated;
grant execute on function private.move_available(uuid, uuid) to authenticated;
grant execute on function private.can_decide_move(public.budget_moves) to authenticated;

revoke execute on function public.custody_accounts(uuid) from public, anon;
revoke execute on function public.custody_recipients(uuid) from public, anon;
grant execute on function public.custody_recipients(uuid) to authenticated;
revoke execute on function public.send_custody(text, uuid, uuid, uuid, numeric, text, text, text, text) from public, anon;
revoke execute on function public.answer_custody(uuid, boolean, text) from public, anon;
revoke execute on function public.cancel_custody(uuid) from public, anon;
revoke execute on function public.settle_custody(uuid, uuid, numeric, text) from public, anon;
revoke execute on function public.reimburse_invoices(uuid[]) from public, anon;
revoke execute on function public.request_budget_move(uuid, uuid, uuid, numeric, text) from public, anon;
revoke execute on function public.decide_budget_move(uuid, boolean, text) from public, anon;
revoke execute on function public.cancel_budget_move(uuid) from public, anon;
grant execute on function public.custody_accounts(uuid) to authenticated;
grant execute on function public.send_custody(text, uuid, uuid, uuid, numeric, text, text, text, text) to authenticated;
grant execute on function public.answer_custody(uuid, boolean, text) to authenticated;
grant execute on function public.cancel_custody(uuid) to authenticated;
grant execute on function public.settle_custody(uuid, uuid, numeric, text) to authenticated;
grant execute on function public.reimburse_invoices(uuid[]) to authenticated;
grant execute on function public.request_budget_move(uuid, uuid, uuid, numeric, text) to authenticated;
grant execute on function public.decide_budget_move(uuid, boolean, text) to authenticated;
grant execute on function public.cancel_budget_move(uuid) to authenticated;
