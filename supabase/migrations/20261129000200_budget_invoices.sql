-- =====================================================================
-- منظومة عنان — المرحلة 5 (أ): بنود الميزانية التفصيلية والفواتير وطابور المحاسب
-- البنود تبدأ من الميزانية التقديرية المعتمدة في المقترح، ويوزعها قائد المشروع
-- ثم يعتمدها (متطلب «الميزانية التفصيلية»). الفاتورة يرفعها عضو اللجنة على بندها،
-- والمحاسب يعتمدها أو يعيدها أو يرفضها بسبب. كل عملية مالية في سجل التدقيق.
-- القراءة الآلية للفاتورة مؤجلة حتى تُحسم الاستضافة (عمود ocr محجوز لها).
-- =====================================================================

create table public.project_budgets (
  project_id    uuid primary key references public.projects (id) on delete cascade,
  section       public.section not null,
  cap           numeric(12, 2),                 -- الإجمالي التقديري المعتمد في المقترح
  status        text not null default 'draft' check (status in ('draft', 'final')),
  finalized_at  timestamptz,
  finalized_by  uuid references public.profiles (id)
);
create trigger project_budgets_section before insert or update on public.project_budgets
  for each row execute function private.team_member_section();

create table public.budget_lines (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  section     public.section not null,
  name        text not null check (length(btrim(name)) between 2 and 80),
  grp         text not null default 'general' check (grp in ('committee', 'general', 'type')),
  committee   public.committee,
  planned     numeric(12, 2) not null default 0 check (planned between 0 and 10000000),
  note        text check (note is null or length(note) <= 300),
  sort        int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (project_id, name),
  check ((grp = 'committee') = (committee is not null))
);
create index budget_lines_project_idx on public.budget_lines (project_id, sort);
create trigger budget_lines_section before insert or update on public.budget_lines
  for each row execute function private.team_member_section();
create trigger budget_lines_touch before update on public.budget_lines
  for each row execute function private.touch_updated_at();

create table public.invoices (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete cascade,
  section        public.section not null,
  project_name   text not null default '',
  line_id        uuid not null references public.budget_lines (id),
  committee      public.committee,
  vendor         text not null check (length(btrim(vendor)) between 2 and 120),
  subtotal       numeric(12, 2) not null check (subtotal >= 0),
  vat            numeric(12, 2) not null default 0 check (vat >= 0),
  total          numeric(12, 2) generated always as (subtotal + vat) stored,
  kind           text not null check (kind in ('tax', 'non_tax', 'none')),
  no_doc_reason  text check (no_doc_reason is null or length(no_doc_reason) <= 200),
  pay_method     text not null check (pay_method in ('custody', 'personal', 'org')),
  payer_id       uuid references public.profiles (id),
  spent_on       date,
  file_path      text,
  file_name      text,
  note           text check (note is null or length(note) <= 500),
  ocr            jsonb,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'returned', 'rejected', 'cancelled')),
  decision_note  text check (decision_note is null or length(decision_note) <= 500),
  created_by     uuid references public.profiles (id),
  decided_by     uuid references public.profiles (id),
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (kind <> 'none' or no_doc_reason is not null),
  check (kind = 'tax' or vat = 0)
);
create index invoices_project_idx on public.invoices (project_id, status);
create index invoices_pending_idx on public.invoices (created_at) where status = 'pending';
create trigger invoices_section before insert or update on public.invoices
  for each row execute function private.team_member_section();
create trigger invoices_touch before update on public.invoices
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- الصلاحيات
-- ---------------------------------------------------------------------
-- من يعتمد الفواتير: المحاسب، ومن مُنح «اعتماد الفواتير»، ومدير المشاريع
create function private.can_approve_invoices(s public.section) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role_in('accountant', s, null) or private.has_grant('approve_invoices')
      or private.has_role_in('project_manager', s, null)
$$;

-- من يرفع فاتورة على بند: بند لجنة لأعضائها، والبنود العامة لمن يعدّل المشروع
create function private.can_spend_line(p_line uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.budget_lines l where l.id = p_line and (
    case when l.committee is null then private.can_edit_project(l.project_id)
         else private.can_write_plan(l.project_id, l.committee) end))
$$;

-- ما بقي في البند بعد المصروف المعتمد والمحجوز (الفواتير قيد المراجعة)
create function private.line_remaining(p_line uuid, p_skip uuid default null) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select l.planned from public.budget_lines l where l.id = p_line), 0)
       - coalesce((select sum(i.total) from public.invoices i
                    where i.line_id = p_line and i.status in ('pending', 'approved') and i.id is distinct from p_skip), 0)
$$;

-- ---------------------------------------------------------------------
-- البنود الأولى لكل مشروع: من الميزانية التقديرية في المقترح، وبنود اللجان والبنود العامة
-- ---------------------------------------------------------------------
create function private.seed_budget(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; b jsonb := '[]'; v_cap numeric; c public.committee; i int := 0; x jsonb; v_c public.committee;
  map constant jsonb := '{"التطويري":"development","التربوي":"educational","الفعاليات":"events","الرياضي":"sports","التغذية":"food","اللوجستي":"logistics","التحفيزي":"motivation","الإعلامي":"media","التطوير":"improvement"}';
  lbl constant jsonb := '{"development":"اللجنة التطويرية","educational":"اللجنة التربوية","events":"لجنة الفعاليات","sports":"اللجنة الرياضية","food":"لجنة التغذية","logistics":"اللجنة اللوجستية","motivation":"اللجنة التحفيزية","media":"اللجنة الإعلامية","improvement":"لجنة التطوير"}';
begin
  select * into pr from public.projects where id = pid;
  if pr.proposal_id is not null then
    select coalesce(p.budget, '[]') into b from public.proposals p where p.id = pr.proposal_id;
    select sum(coalesce((e->>'amount')::numeric, 0)) into v_cap from jsonb_array_elements(b) e;
  end if;
  insert into public.project_budgets (project_id, section, cap) values (pid, pr.section, v_cap) on conflict do nothing;

  for x in select * from jsonb_array_elements(b) loop
    i := i + 1;
    v_c := case when x->>'group' = 'committee' then (map->>(x->>'name'))::public.committee end;
    insert into public.budget_lines (project_id, name, grp, committee, planned, note, sort)
    values (pid, coalesce(lbl->>(v_c::text), btrim(x->>'name')),
            case when v_c is not null then 'committee' when x->>'group' = 'type' then 'type' else 'general' end,
            v_c, greatest(coalesce((x->>'amount')::numeric, 0), 0), nullif(btrim(x->>'note'), ''), i)
    on conflict (project_id, name) do nothing;
  end loop;

  foreach c in array pr.active_committees loop
    i := i + 1;
    insert into public.budget_lines (project_id, name, grp, committee, sort) values (pid, lbl->>(c::text), 'committee', c, i)
    on conflict (project_id, name) do nothing;
  end loop;
  insert into public.budget_lines (project_id, name, grp, sort)
  select pid, g, 'general', 100 + o from unnest(array['الجوائز', 'مكافآت المشرفين', 'الإعلام', 'الطوارئ']) with ordinality t(g, o)
  on conflict (project_id, name) do nothing;
end $$;

create function private.project_seed_budget() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.seed_budget(new.id);
  return new;
end $$;
create trigger projects_seed_budget after insert on public.projects
  for each row execute function private.project_seed_budget();

select private.seed_budget(id) from public.projects;

-- ---------------------------------------------------------------------
-- البنود: يوزعها من يعدّل المشروع ما دامت مسودة، ومدير المشاريع دائماً
-- ---------------------------------------------------------------------
create function private.budget_open(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select b.status = 'draft' from public.project_budgets b where b.project_id = pid)
      or exists (select 1 from public.projects p where p.id = pid and private.has_role_in('project_manager', p.section, null))
$$;

create function public.save_budget_line(p_project uuid, p_id uuid, p_name text, p_committee public.committee,
                                        p_planned numeric, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_old numeric;
begin
  if not private.can_edit_project(p_project) then
    raise exception 'توزيع الميزانية لقائد المشروع' using errcode = 'insufficient_privilege';
  end if;
  if not coalesce(private.budget_open(p_project), false) then
    raise exception 'الميزانية التفصيلية معتمدة، والتعديل بعدها بالمناقلة' using errcode = 'check_violation';
  end if;
  if p_planned is null or p_planned < 0 then
    raise exception 'اكتب المبلغ' using errcode = 'check_violation';
  end if;
  if p_id is null then
    if length(btrim(coalesce(p_name, ''))) < 2 then
      raise exception 'اكتب اسم البند' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.budget_lines where project_id = p_project and name = btrim(p_name)) then
      raise exception 'البند موجود' using errcode = 'unique_violation';
    end if;
    insert into public.budget_lines (project_id, name, grp, committee, planned, note, sort)
    values (p_project, btrim(p_name), case when p_committee is null then 'general' else 'committee' end, p_committee, p_planned,
            nullif(btrim(p_note), ''), coalesce((select max(sort) + 1 from public.budget_lines where project_id = p_project), 1))
    returning id into v_id;
  else
    select planned into v_old from public.budget_lines where id = p_id and project_id = p_project;
    if not found then raise exception 'البند غير موجود' using errcode = 'check_violation'; end if;
    if p_planned < (select coalesce(sum(total), 0) from public.invoices where line_id = p_id and status in ('pending', 'approved')) then
      raise exception 'المبلغ أقل من المصروف على البند' using errcode = 'check_violation';
    end if;
    update public.budget_lines set planned = p_planned, note = nullif(btrim(p_note), '') where id = p_id returning id into v_id;
  end if;
  perform private.write_audit('budget.line', 'budget_lines', v_id::text,
    jsonb_build_object('project', p_project, 'name', p_name, 'from', v_old, 'to', p_planned));
  return v_id;
end $$;

create function public.delete_budget_line(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.budget_lines;
begin
  select * into l from public.budget_lines where id = p_id;
  if not found then raise exception 'البند غير موجود' using errcode = 'check_violation'; end if;
  if not private.can_edit_project(l.project_id) or not coalesce(private.budget_open(l.project_id), false) then
    raise exception 'لا يُحذف البند بعد اعتماد الميزانية' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.invoices where line_id = p_id) then
    raise exception 'على البند فواتير، فلا يُحذف' using errcode = 'check_violation';
  end if;
  delete from public.budget_lines where id = p_id;
  perform private.write_audit('budget.line_delete', 'budget_lines', p_id::text, jsonb_build_object('project', l.project_id, 'name', l.name));
end $$;

create function public.finalize_budget(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.project_budgets; v_sum numeric; pr public.projects;
begin
  if not private.can_edit_project(p_project) then
    raise exception 'يعتمد الميزانية التفصيلية قائد المشروع' using errcode = 'insufficient_privilege';
  end if;
  select * into b from public.project_budgets where project_id = p_project for update;
  if b.status = 'final' then return; end if;
  select coalesce(sum(planned), 0) into v_sum from public.budget_lines where project_id = p_project;
  if v_sum <= 0 then
    raise exception 'وزّع الميزانية على البنود أولاً' using errcode = 'check_violation';
  end if;
  if b.cap is not null and v_sum > b.cap then
    raise exception 'مجموع البنود % أكبر من المعتمد %', v_sum, b.cap using errcode = 'check_violation';
  end if;
  update public.project_budgets set status = 'final', finalized_at = now(), finalized_by = private.effective_uid() where project_id = p_project;
  perform private.fire_event(p_project, 'budget.detailed');
  perform private.write_audit('budget.finalize', 'project_budgets', p_project::text, jsonb_build_object('total', v_sum, 'cap', b.cap));
  select * into pr from public.projects where id = p_project;
  perform private.notify(pr.stage_leader_id, 'budget.final', 'اعتُمدت الميزانية التفصيلية', pr.name, '/projects/' || p_project || '/budget');
end $$;

-- ---------------------------------------------------------------------
-- الفواتير
-- ---------------------------------------------------------------------
create function public.submit_invoice(p_id uuid, p_line uuid, p_vendor text, p_subtotal numeric, p_vat numeric, p_kind text,
                                      p_no_doc_reason text, p_pay text, p_payer uuid, p_spent_on date,
                                      p_file_path text, p_file_name text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.budget_lines; v public.invoices; v_id uuid; v_vat numeric; pr public.projects;
begin
  select * into l from public.budget_lines where id = p_line;
  if not found then raise exception 'اختر البند' using errcode = 'check_violation'; end if;
  if not private.can_spend_line(p_line) then
    raise exception 'ترفع الفاتورة اللجنة صاحبة البند' using errcode = 'insufficient_privilege';
  end if;
  if p_id is not null then
    select * into v from public.invoices where id = p_id for update;
    if not found or v.created_by is distinct from private.effective_uid() or v.status <> 'returned' then
      raise exception 'تُعدَّل الفاتورة المعادة فقط، ويعدّلها من رفعها' using errcode = 'insufficient_privilege';
    end if;
  end if;
  if p_kind not in ('tax', 'non_tax', 'none') or p_pay not in ('custody', 'personal', 'org') then
    raise exception 'نوع أو طريقة دفع غير معروفة' using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_vendor, ''))) < 2 then
    raise exception 'اكتب الجهة' using errcode = 'check_violation';
  end if;
  if p_subtotal is null or p_subtotal <= 0 then
    raise exception 'اكتب المبلغ' using errcode = 'check_violation';
  end if;
  v_vat := case when p_kind = 'tax' then coalesce(p_vat, 0) else 0 end;
  if v_vat < 0 then raise exception 'الضريبة لا تكون سالبة' using errcode = 'check_violation'; end if;
  if p_kind <> 'none' and p_file_path is null then
    raise exception 'صوّر الفاتورة أو ارفعها' using errcode = 'check_violation';
  end if;
  if p_kind = 'none' and length(btrim(coalesce(p_no_doc_reason, ''))) < 3 then
    raise exception 'اكتب سبب عدم وجود فاتورة' using errcode = 'check_violation';
  end if;
  if p_file_path is not null and p_file_path not like 'projects/' || l.project_id || '/invoices/%' then
    raise exception 'مسار الملف غير صالح' using errcode = 'check_violation';
  end if;
  select * into pr from public.projects where id = l.project_id;

  if p_id is null then
    insert into public.invoices (project_id, project_name, line_id, committee, vendor, subtotal, vat, kind, no_doc_reason, pay_method,
                                 payer_id, spent_on, file_path, file_name, note, created_by)
    values (l.project_id, pr.name, l.id, l.committee, btrim(p_vendor), p_subtotal, v_vat, p_kind,
            case when p_kind = 'none' then btrim(p_no_doc_reason) end, p_pay,
            case when p_pay = 'personal' then coalesce(p_payer, private.effective_uid()) end, p_spent_on,
            p_file_path, left(p_file_name, 200), nullif(btrim(p_note), ''), private.effective_uid())
    returning id into v_id;
  else
    update public.invoices
       set line_id = l.id, committee = l.committee, vendor = btrim(p_vendor), subtotal = p_subtotal, vat = v_vat, kind = p_kind,
           no_doc_reason = case when p_kind = 'none' then btrim(p_no_doc_reason) end, pay_method = p_pay,
           payer_id = case when p_pay = 'personal' then coalesce(p_payer, private.effective_uid()) end, spent_on = p_spent_on,
           file_path = coalesce(p_file_path, file_path), file_name = coalesce(left(p_file_name, 200), file_name),
           note = nullif(btrim(p_note), ''), status = 'pending', decided_by = null, decided_at = null
     where id = p_id returning id into v_id;
  end if;
  perform private.write_audit('invoice.submit', 'invoices', v_id::text,
    jsonb_build_object('project', l.project_id, 'line', l.name, 'vendor', p_vendor, 'total', p_subtotal + v_vat, 'pay', p_pay));
  perform private.notify_role('accountant', pr.section, null, 'invoice.new', 'فاتورة جديدة: ' || btrim(p_vendor),
                              pr.name || ' · ' || l.name, '/finance');
  return v_id;
end $$;

create function private.decide_one_invoice(p_id uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.invoices; v_status text; v_word text;
begin
  select * into v from public.invoices where id = p_id for update;
  if not found then raise exception 'الفاتورة غير موجودة' using errcode = 'check_violation'; end if;
  if not private.can_approve_invoices(v.section) then
    raise exception 'يعتمد الفواتير المحاسب' using errcode = 'insufficient_privilege';
  end if;
  if v.status <> 'pending' then
    raise exception 'الفاتورة ليست بانتظار القرار' using errcode = 'check_violation';
  end if;
  if p_decision in ('return', 'reject') and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'اكتب السبب' using errcode = 'check_violation';
  end if;
  v_status := case p_decision when 'approve' then 'approved' when 'return' then 'returned' when 'reject' then 'rejected' end;
  if v_status is null then raise exception 'قرار غير معروف' using errcode = 'check_violation'; end if;
  v_word := case v_status when 'approved' then 'اعتُمدت' when 'returned' then 'أُعيدت للتصحيح' else 'رُفضت' end;
  update public.invoices set status = v_status, decision_note = nullif(btrim(p_note), ''), decided_by = private.effective_uid(), decided_at = now()
   where id = p_id;
  perform private.write_audit('invoice.' || p_decision, 'invoices', p_id::text,
    jsonb_build_object('project', v.project_id, 'total', v.total, 'vendor', v.vendor), nullif(btrim(p_note), ''));
  perform private.notify(v.created_by, 'invoice.decision', 'فاتورة ' || v.vendor || ': ' || v_word, nullif(btrim(p_note), ''),
                         '/projects/' || v.project_id || '/budget?inv=' || v.id)
   where v.created_by is distinct from private.effective_uid();
end $$;

create function public.decide_invoice(p_id uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.decide_one_invoice(p_id, p_decision, p_note);
end $$;

-- الاعتماد الجماعي للسليمة فقط: لها صورة، وليست «بدون فاتورة»، وبلا ملاحظة، ولا تتجاوز بندها
create function public.approve_invoices(p_ids uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare v public.invoices; n int := 0;
begin
  for v in select * from public.invoices where id = any(p_ids) and status = 'pending' order by created_at loop
    if v.file_path is not null and v.kind <> 'none' and v.note is null and private.line_remaining(v.line_id) >= 0 then
      perform private.decide_one_invoice(v.id, 'approve', null);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create function public.cancel_invoice(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.invoices;
begin
  select * into v from public.invoices where id = p_id for update;
  if not found or v.created_by is distinct from private.effective_uid() or v.status not in ('pending', 'returned') then
    raise exception 'يسحب الفاتورة من رفعها قبل اعتمادها' using errcode = 'insufficient_privilege';
  end if;
  update public.invoices set status = 'cancelled' where id = p_id;
  perform private.write_audit('invoice.cancel', 'invoices', p_id::text, jsonb_build_object('project', v.project_id, 'total', v.total));
end $$;

-- صور الفواتير: من يحق له الرفع على أي بند في المشروع
create policy invoice_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files'
    and (storage.foldername(name))[1] = 'projects' and (storage.foldername(name))[3] = 'invoices'
    and exists (select 1 from public.budget_lines l
                 where l.project_id = private.try_uuid((storage.foldername(name))[2]) and private.can_spend_line(l.id)));

alter table public.project_budgets enable row level security;
alter table public.budget_lines enable row level security;
alter table public.invoices enable row level security;
create policy project_budgets_read on public.project_budgets for select to authenticated using (private.can_view_project(project_id));
create policy budget_lines_read on public.budget_lines for select to authenticated using (private.can_view_project(project_id));
create policy invoices_read on public.invoices for select to authenticated using (private.can_view_project(project_id));

revoke all on public.project_budgets, public.budget_lines, public.invoices from anon;
grant select on public.project_budgets, public.budget_lines, public.invoices to authenticated;

revoke execute on all functions in schema private from public, anon;
revoke execute on function private.seed_budget(uuid) from authenticated;
revoke execute on function private.project_seed_budget() from authenticated;
revoke execute on function private.decide_one_invoice(uuid, text, text) from authenticated;
grant execute on function private.can_approve_invoices(public.section) to authenticated;
grant execute on function private.can_spend_line(uuid) to authenticated;
grant execute on function private.line_remaining(uuid, uuid) to authenticated;
grant execute on function private.budget_open(uuid) to authenticated;

revoke execute on function public.save_budget_line(uuid, uuid, text, public.committee, numeric, text) from public, anon;
revoke execute on function public.delete_budget_line(uuid) from public, anon;
revoke execute on function public.finalize_budget(uuid) from public, anon;
revoke execute on function public.submit_invoice(uuid, uuid, text, numeric, numeric, text, text, text, uuid, date, text, text, text) from public, anon;
revoke execute on function public.decide_invoice(uuid, text, text) from public, anon;
revoke execute on function public.approve_invoices(uuid[]) from public, anon;
revoke execute on function public.cancel_invoice(uuid) from public, anon;
grant execute on function public.save_budget_line(uuid, uuid, text, public.committee, numeric, text) to authenticated;
grant execute on function public.delete_budget_line(uuid) to authenticated;
grant execute on function public.finalize_budget(uuid) to authenticated;
grant execute on function public.submit_invoice(uuid, uuid, text, numeric, numeric, text, text, text, uuid, date, text, text, text) to authenticated;
grant execute on function public.decide_invoice(uuid, text, text) to authenticated;
grant execute on function public.approve_invoices(uuid[]) to authenticated;
grant execute on function public.cancel_invoice(uuid) to authenticated;
