-- =====================================================================
-- منظومة عنان — المرحلة 4 (ج): الاحتياجات والمستودع وطلبات التصميم
-- الاحتياج: تطلبه اللجنة. من المستودع يُحجز مباشرة إن توفرت الكمية (ويختفي عن غيره)،
-- وإلا يصل للجنة اللوجستية لتعالجه: شراء، أو استعارة، أو رفض. ثم يُسلَّم، ويُرجع ما كان من المستودع.
-- التصميم: تطلبه اللجنة من ماي اي، ويمر بمسار: لم يبدأ ← قيد التصميم ← نموذج أولي
-- ← نهائي معتمد ← قيد الطباعة ← طُبع. اللجنة تعتمد النموذج أو تعيده بملاحظة.
-- =====================================================================

-- ---------------------------------------------------------------- المستودع
create table public.warehouse_items (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(btrim(name)) between 2 and 120),
  unit        text not null default 'قطعة' check (length(unit) between 1 and 30),
  location    text check (location is null or length(location) <= 100),
  qty         int not null default 0 check (qty between 0 and 100000),
  notes       text check (notes is null or length(notes) <= 500),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index warehouse_items_name_idx on public.warehouse_items (lower(btrim(name))) where active;
create trigger warehouse_items_touch before update on public.warehouse_items
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------- الاحتياجات
create table public.needs (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete cascade,
  section        public.section not null,
  project_name   text not null default '',
  committee      public.committee not null,
  title          text not null check (length(btrim(title)) between 2 and 120),
  qty            int not null check (qty between 1 and 10000),
  unit           text not null default 'قطعة' check (length(unit) between 1 and 30),
  meeting_id     uuid references public.meetings (id) on delete set null,
  note           text check (note is null or length(note) <= 500),
  source         text not null check (source in ('warehouse', 'purchase', 'lend')),
  wh_item        uuid references public.warehouse_items (id),
  status         text not null default 'new'
                 check (status in ('new', 'reserved', 'to_buy', 'bought', 'lend', 'delivered', 'returned', 'rejected', 'cancelled')),
  cost           numeric(10, 2) check (cost is null or cost between 0 and 1000000),
  decision_note  text check (decision_note is null or length(decision_note) <= 500),
  requested_by   uuid references public.profiles (id),
  handled_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index needs_project_idx on public.needs (project_id, committee, status);
create index needs_wh_idx on public.needs (wh_item) where wh_item is not null;
create trigger needs_section before insert or update on public.needs
  for each row execute function private.team_member_section();
create trigger needs_touch before update on public.needs
  for each row execute function private.touch_updated_at();

-- المتوفر = الكمية ناقص المحجوز والمسلَّم الذي لم يرجع
create function private.wh_available(p_item uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select w.qty from public.warehouse_items w where w.id = p_item), 0)
       - coalesce((select sum(n.qty) from public.needs n
                    where n.wh_item = p_item and n.status in ('reserved', 'delivered')), 0)::int
$$;

create function private.can_manage_warehouse() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role('warehouse_manager') or private.is_admin()
$$;

-- من يعالج احتياجات مشروع: من يعدّله، وأعضاء اللوجستية فيه، ومسؤول المستودع
create function private.can_process_needs(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_write_plan(pid, 'logistics') or private.has_role('warehouse_manager')
$$;

-- المستودع: الأصناف والمتوفر (للداخليين)
create function public.warehouse_stock() returns table (id uuid, name text, unit text, location text, qty int, available int, notes text)
language sql stable security definer set search_path = '' as $$
  select w.id, w.name, w.unit, w.location, w.qty, private.wh_available(w.id), w.notes
    from public.warehouse_items w
   where w.active and private.is_internal()
   order by w.name
$$;

create function public.save_warehouse_item(p_id uuid, p_name text, p_unit text, p_location text, p_qty int, p_notes text, p_active boolean default true)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_used int;
begin
  if not private.can_manage_warehouse() then
    raise exception 'إدارة المستودع لمسؤول المستودع ومدير المشاريع' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'اكتب اسم الصنف' using errcode = 'check_violation';
  end if;
  if p_qty is null or p_qty < 0 then
    raise exception 'اكتب الكمية' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.warehouse_items w where w.active and lower(btrim(w.name)) = lower(btrim(p_name))
              and w.id is distinct from p_id) and coalesce(p_active, true) then
    raise exception 'الصنف موجود في المستودع' using errcode = 'unique_violation';
  end if;
  if p_id is not null then
    select coalesce(sum(n.qty), 0) into v_used from public.needs n where n.wh_item = p_id and n.status in ('reserved', 'delivered');
    if p_qty < v_used or (not coalesce(p_active, true) and v_used > 0) then
      raise exception 'محجوز من هذا الصنف % حالياً' , v_used using errcode = 'check_violation';
    end if;
    update public.warehouse_items
       set name = btrim(p_name), unit = coalesce(nullif(btrim(p_unit), ''), 'قطعة'), location = nullif(btrim(p_location), ''),
           qty = p_qty, notes = nullif(btrim(p_notes), ''), active = coalesce(p_active, true)
     where id = p_id returning id into v_id;
    if v_id is null then raise exception 'الصنف غير موجود' using errcode = 'check_violation'; end if;
  else
    insert into public.warehouse_items (name, unit, location, qty, notes)
    values (btrim(p_name), coalesce(nullif(btrim(p_unit), ''), 'قطعة'), nullif(btrim(p_location), ''), p_qty, nullif(btrim(p_notes), ''))
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- متطلب الجاهزية: كل احتياجات اللقاء الأول محجوزة أو مشتراة أو مستعارة
create function private.check_first_meeting_needs(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_first uuid;
begin
  select m.id into v_first from public.meetings m where m.project_id = pid order by m.meeting_date, m.start_min limit 1;
  if v_first is null then return; end if;
  if exists (select 1 from public.needs n where n.project_id = pid and n.meeting_id = v_first and n.status not in ('cancelled', 'rejected'))
     and not exists (select 1 from public.needs n where n.project_id = pid and n.meeting_id = v_first and n.status in ('new', 'to_buy')) then
    perform private.fire_event(pid, 'needs.first_meeting_reserved');
  end if;
end $$;

-- طلب احتياج من لجنة
create function public.request_need(p_project uuid, p_committee public.committee, p_title text, p_qty int, p_unit text,
                                    p_meeting uuid, p_note text, p_source text, p_wh_item uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_status text := 'new'; v_avail int; pr public.projects; w public.warehouse_items; v_title text;
begin
  if not private.can_write_plan(p_project, p_committee) then
    raise exception 'يطلب الاحتياج أعضاء اللجنة' using errcode = 'insufficient_privilege';
  end if;
  select * into pr from public.projects where id = p_project;
  if p_source not in ('warehouse', 'purchase', 'lend') then
    raise exception 'مصدر غير معروف' using errcode = 'check_violation';
  end if;
  if p_qty is null or p_qty < 1 then
    raise exception 'اكتب العدد' using errcode = 'check_violation';
  end if;
  if p_meeting is not null and not exists (select 1 from public.meetings m where m.id = p_meeting and m.project_id = p_project) then
    raise exception 'اللقاء ليس من هذا المشروع' using errcode = 'check_violation';
  end if;
  v_title := btrim(coalesce(p_title, ''));
  if p_source = 'warehouse' then
    select * into w from public.warehouse_items where id = p_wh_item and active;
    if not found then
      raise exception 'اختر الصنف من المستودع' using errcode = 'check_violation';
    end if;
    v_avail := private.wh_available(w.id);
    if v_avail < p_qty then
      raise exception 'المتوفر في المستودع % فقط', greatest(v_avail, 0) using errcode = 'check_violation';
    end if;
    v_status := 'reserved';
    v_title := w.name;
  end if;
  if length(v_title) < 2 then
    raise exception 'اكتب الصنف' using errcode = 'check_violation';
  end if;
  insert into public.needs (project_id, project_name, committee, title, qty, unit, meeting_id, note, source, wh_item, status, requested_by)
  values (p_project, pr.name, p_committee, v_title, p_qty, coalesce(nullif(btrim(p_unit), ''), case when w.id is not null then w.unit else 'قطعة' end),
          p_meeting, nullif(btrim(p_note), ''), p_source, case when p_source = 'warehouse' then w.id end, v_status, private.effective_uid())
  returning id into v_id;

  -- اللوجستية تعالج ما ليس من المستودع
  if v_status = 'new' then
    perform private.notify(tm.user_id, 'need.new', 'احتياج جديد: ' || v_title, pr.name, '/projects/' || p_project || '/needs')
       from public.team_members tm
      where tm.project_id = p_project and tm.committee = 'logistics' and tm.is_head
        and tm.user_id is distinct from private.effective_uid();
  else
    perform private.notify_role('warehouse_manager', null, null, 'need.reserved', 'حجز من المستودع: ' || v_title,
                                pr.name || ' · ' || p_qty, '/needs');
  end if;
  perform private.check_first_meeting_needs(p_project);
  return v_id;
end $$;

-- معالجة: reserve | buy | bought | lend | reject | deliver | return
create function public.process_need(p_need uuid, p_action text, p_cost numeric default null, p_note text default null, p_wh_item uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare n public.needs; v_avail int; v_status text; v_word text;
begin
  select * into n from public.needs where id = p_need for update;
  if not found then raise exception 'الاحتياج غير موجود' using errcode = 'check_violation'; end if;
  if not private.can_process_needs(n.project_id) then
    raise exception 'تعالج الاحتياجات اللجنة اللوجستية ومسؤول المستودع' using errcode = 'insufficient_privilege';
  end if;
  if p_action = 'reserve' then
    if n.status not in ('new', 'to_buy') then raise exception 'لا يُحجز في هذه الحالة' using errcode = 'check_violation'; end if;
    if not exists (select 1 from public.warehouse_items w where w.id = p_wh_item and w.active) then
      raise exception 'اختر الصنف من المستودع' using errcode = 'check_violation';
    end if;
    v_avail := private.wh_available(p_wh_item);
    if v_avail < n.qty then
      raise exception 'المتوفر في المستودع % فقط', greatest(v_avail, 0) using errcode = 'check_violation';
    end if;
    update public.needs set status = 'reserved', source = 'warehouse', wh_item = p_wh_item, handled_by = private.effective_uid() where id = p_need;
    v_word := 'حُجز من المستودع';
  elsif p_action = 'buy' then
    if n.status <> 'new' then raise exception 'لا يتحول للشراء في هذه الحالة' using errcode = 'check_violation'; end if;
    update public.needs set status = 'to_buy', source = 'purchase', wh_item = null, handled_by = private.effective_uid() where id = p_need;
    v_word := 'بانتظار الشراء';
  elsif p_action = 'bought' then
    if n.status <> 'to_buy' then raise exception 'سجّل الشراء بعد تحويله للشراء' using errcode = 'check_violation'; end if;
    if p_cost is null or p_cost < 0 then raise exception 'اكتب التكلفة' using errcode = 'check_violation'; end if;
    update public.needs set status = 'bought', cost = p_cost, handled_by = private.effective_uid() where id = p_need;
    v_word := 'تم الشراء';
  elsif p_action = 'lend' then
    if n.status not in ('new', 'to_buy') then raise exception 'لا يتحول للاستعارة في هذه الحالة' using errcode = 'check_violation'; end if;
    if length(btrim(coalesce(p_note, ''))) < 2 then raise exception 'اكتب ممن الاستعارة' using errcode = 'check_violation'; end if;
    update public.needs set status = 'lend', source = 'lend', wh_item = null, decision_note = btrim(p_note), handled_by = private.effective_uid() where id = p_need;
    v_word := 'استعارة';
  elsif p_action = 'reject' then
    if n.status not in ('new', 'to_buy', 'reserved') then raise exception 'لا يُرفض في هذه الحالة' using errcode = 'check_violation'; end if;
    if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'اكتب سبب الرفض' using errcode = 'check_violation'; end if;
    update public.needs set status = 'rejected', decision_note = btrim(p_note), handled_by = private.effective_uid() where id = p_need;
    v_word := 'رُفض';
  elsif p_action = 'deliver' then
    if n.status not in ('reserved', 'bought', 'lend') then raise exception 'لا يُسلَّم في هذه الحالة' using errcode = 'check_violation'; end if;
    update public.needs set status = 'delivered', handled_by = private.effective_uid() where id = p_need;
    v_word := 'سُلِّم';
  elsif p_action = 'return' then
    if n.status <> 'delivered' or n.source <> 'warehouse' then raise exception 'الإرجاع لما سُلِّم من المستودع' using errcode = 'check_violation'; end if;
    update public.needs set status = 'returned', handled_by = private.effective_uid() where id = p_need;
    v_word := 'أُرجع للمستودع';
  else
    raise exception 'إجراء غير معروف' using errcode = 'check_violation';
  end if;
  perform private.check_first_meeting_needs(n.project_id);
  perform private.notify(n.requested_by, 'need.update', n.title || ': ' || v_word, nullif(btrim(p_note), ''),
                         '/projects/' || n.project_id || '/committees/' || n.committee)
   where n.requested_by is distinct from private.effective_uid();
end $$;

-- إلغاء من اللجنة قبل التسليم
create function public.cancel_need(p_need uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.needs;
begin
  select * into n from public.needs where id = p_need for update;
  if not found then raise exception 'الاحتياج غير موجود' using errcode = 'check_violation'; end if;
  if not private.can_write_plan(n.project_id, n.committee) then
    raise exception 'يلغي الطلب أعضاء اللجنة' using errcode = 'insufficient_privilege';
  end if;
  if n.status not in ('new', 'reserved', 'to_buy', 'lend') then
    raise exception 'لا يُلغى الطلب بعد شرائه أو تسليمه' using errcode = 'check_violation';
  end if;
  update public.needs set status = 'cancelled' where id = p_need;
  perform private.check_first_meeting_needs(n.project_id);
end $$;

-- ---------------------------------------------------------------- طلبات التصميم
create table public.design_requests (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  section       public.section not null,
  project_name  text not null default '',
  committee     public.committee not null,
  title         text not null check (length(btrim(title)) between 2 and 150),
  kind          text not null check (length(kind) between 2 and 40),
  meeting_id    uuid references public.meetings (id) on delete set null,
  size          text check (size is null or length(size) <= 60),
  due_on        date,
  printed       boolean not null default false,
  copies        int check (copies is null or copies between 1 and 100000),
  material      text check (material is null or length(material) <= 40),
  printer       text check (printer is null or length(printer) <= 60),
  details       text check (details is null or length(details) <= 3000),
  status        smallint not null default 0 check (status between 0 and 5),
  cancelled     boolean not null default false,
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (printed or status <= 3)
);
create index design_requests_project_idx on public.design_requests (project_id, committee);
create index design_requests_open_idx on public.design_requests (status) where not cancelled;
create trigger design_requests_section before insert or update on public.design_requests
  for each row execute function private.team_member_section();
create trigger design_requests_touch before update on public.design_requests
  for each row execute function private.touch_updated_at();

-- السجل: ملاحظات، وتغيير الحالة، والنسخ المرفوعة
create table public.design_events (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references public.design_requests (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  section     public.section not null,
  kind        text not null check (kind in ('note', 'status', 'file')),
  body        text check (body is null or length(body) <= 2000),
  status      smallint,
  file_path   text,
  file_name   text,
  by_user     uuid references public.profiles (id),
  at          timestamptz not null default now()
);
create index design_events_req_idx on public.design_events (request_id, at);
create trigger design_events_section before insert or update on public.design_events
  for each row execute function private.team_member_section();

create function private.design_word(s int) returns text
language sql immutable set search_path = '' as $$
  select (array['لم يبدأ', 'قيد التصميم', 'نموذج أولي', 'نهائي معتمد', 'قيد الطباعة', 'طُبع'])[s + 1]
$$;

create function private.can_view_design(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_view_project(pid) or private.has_role('design_vendor')
$$;

create function public.request_design(p_project uuid, p_committee public.committee, p_title text, p_kind text, p_meeting uuid,
                                      p_size text, p_due date, p_printed boolean, p_copies int, p_material text,
                                      p_printer text, p_details text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; pr public.projects;
begin
  if not private.can_write_plan(p_project, p_committee) then
    raise exception 'يطلب التصميم أعضاء اللجنة' using errcode = 'insufficient_privilege';
  end if;
  select * into pr from public.projects where id = p_project;
  if length(btrim(coalesce(p_title, ''))) < 2 then
    raise exception 'اكتب عنوان التصميم' using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_kind, ''))) < 2 then
    raise exception 'اختر نوع التصميم' using errcode = 'check_violation';
  end if;
  if p_meeting is not null and not exists (select 1 from public.meetings m where m.id = p_meeting and m.project_id = p_project) then
    raise exception 'اللقاء ليس من هذا المشروع' using errcode = 'check_violation';
  end if;
  if coalesce(p_printed, false) and (p_copies is null or p_copies < 1) then
    raise exception 'اكتب عدد النسخ المطبوعة' using errcode = 'check_violation';
  end if;
  insert into public.design_requests (project_id, project_name, committee, title, kind, meeting_id, size, due_on, printed,
                                      copies, material, printer, details, created_by)
  values (p_project, pr.name, p_committee, btrim(p_title), btrim(p_kind), p_meeting, nullif(btrim(p_size), ''), p_due,
          coalesce(p_printed, false), case when p_printed then p_copies end, case when p_printed then nullif(btrim(p_material), '') end,
          case when p_printed then nullif(btrim(p_printer), '') end, nullif(btrim(p_details), ''), private.effective_uid())
  returning id into v_id;
  perform private.complete_action(p_project, 'design.request', p_committee);
  perform private.notify_role('design_vendor', null, null, 'design.new', 'طلب تصميم جديد: ' || btrim(p_title),
                              pr.name || coalesce(' · قبل ' || to_char(p_due, 'YYYY-MM-DD'), ''), '/needs?tab=designs&d=' || v_id);
  return v_id;
end $$;

-- تغيير الحالة. ماي اي: تبدأ وتقدّم النموذج وتطبع. اللجنة: تعتمد النموذج (3) أو تعيده (1) بملاحظة.
create function public.set_design_status(p_req uuid, p_status int, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.design_requests; v_vendor boolean; v_team boolean;
begin
  select * into d from public.design_requests where id = p_req for update;
  if not found or d.cancelled then raise exception 'الطلب غير موجود' using errcode = 'check_violation'; end if;
  v_vendor := private.has_role('design_vendor');
  v_team := private.can_write_plan(d.project_id, d.committee);
  if p_status = d.status then return; end if;
  if v_vendor and ((d.status = 0 and p_status = 1) or (d.status = 1 and p_status = 2)
                   or (d.printed and d.status = 3 and p_status = 4) or (d.printed and d.status = 4 and p_status = 5)) then
    null;
  elsif v_team and d.status = 2 and p_status = 3 then
    null;
  elsif v_team and d.status = 2 and p_status = 1 then
    if length(btrim(coalesce(p_note, ''))) < 3 then
      raise exception 'اكتب ملاحظات التعديل' using errcode = 'check_violation';
    end if;
  else
    raise exception 'لا يمكن نقل الطلب إلى «%»', coalesce(private.design_word(p_status), '؟') using errcode = 'insufficient_privilege';
  end if;
  if p_status = 2 and not exists (select 1 from public.design_events e where e.request_id = p_req and e.kind = 'file') then
    raise exception 'ارفع النسخة أولاً' using errcode = 'check_violation';
  end if;
  update public.design_requests set status = p_status where id = p_req;
  insert into public.design_events (request_id, project_id, kind, status, body, by_user)
  values (p_req, d.project_id, 'status', p_status, nullif(btrim(p_note), ''), private.effective_uid());
  if v_vendor and not v_team then
    perform private.notify(d.created_by, 'design.status', d.title || ': ' || private.design_word(p_status),
                           case when p_status = 2 then 'النموذج جاهز لاعتمادك' end,
                           '/projects/' || d.project_id || '/committees/' || d.committee || '?sec=designs&d=' || d.id);
  else
    perform private.notify_role('design_vendor', null, null, 'design.status', d.title || ': ' || private.design_word(p_status),
                                nullif(btrim(p_note), ''), '/needs?tab=designs&d=' || d.id);
  end if;
end $$;

create function public.add_design_note(p_req uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.design_requests;
begin
  select * into d from public.design_requests where id = p_req;
  if not found then raise exception 'الطلب غير موجود' using errcode = 'check_violation'; end if;
  if not (private.has_role('design_vendor') or private.can_write_plan(d.project_id, d.committee)) then
    raise exception 'الملاحظات للجنة الطالبة وماي اي' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_body, ''))) < 2 then
    raise exception 'اكتب الملاحظة' using errcode = 'check_violation';
  end if;
  insert into public.design_events (request_id, project_id, kind, body, by_user)
  values (p_req, d.project_id, 'note', btrim(p_body), private.effective_uid());
end $$;

-- ماي اي ترفع نسخة (الملف في projects/<المشروع>/designs/<الطلب>/)
create function public.add_design_file(p_req uuid, p_path text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.design_requests;
begin
  select * into d from public.design_requests where id = p_req;
  if not found or d.cancelled then raise exception 'الطلب غير موجود' using errcode = 'check_violation'; end if;
  if not private.has_role('design_vendor') then
    raise exception 'ترفع النسخ ماي اي' using errcode = 'insufficient_privilege';
  end if;
  if p_path is null or p_path not like 'projects/' || d.project_id || '/designs/' || d.id || '/%' then
    raise exception 'مسار الملف غير صالح' using errcode = 'check_violation';
  end if;
  insert into public.design_events (request_id, project_id, kind, file_path, file_name, by_user)
  values (p_req, d.project_id, 'file', p_path, left(coalesce(p_name, 'نسخة'), 200), private.effective_uid());
end $$;

create function public.cancel_design(p_req uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.design_requests;
begin
  select * into d from public.design_requests where id = p_req for update;
  if not found or d.cancelled then raise exception 'الطلب غير موجود' using errcode = 'check_violation'; end if;
  if not private.can_write_plan(d.project_id, d.committee) then
    raise exception 'يلغي الطلب أعضاء اللجنة' using errcode = 'insufficient_privilege';
  end if;
  if d.status >= 3 then
    raise exception 'لا يُلغى بعد اعتماده' using errcode = 'check_violation';
  end if;
  update public.design_requests set cancelled = true where id = p_req;
  perform private.notify_role('design_vendor', null, null, 'design.cancel', 'أُلغي طلب تصميم: ' || d.title, d.project_name, '/needs?tab=designs');
end $$;

-- ---------------------------------------------------------------- الملفات
create policy design_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files'
    and (storage.foldername(name))[1] = 'projects' and (storage.foldername(name))[3] = 'designs'
    and private.has_role('design_vendor')
    and exists (select 1 from public.design_requests d
                 where d.id = private.try_uuid((storage.foldername(name))[4])
                   and d.project_id = private.try_uuid((storage.foldername(name))[2])
                   and not d.cancelled));
create policy design_files_read on storage.objects for select to authenticated
  using (bucket_id = 'project-files'
    and (storage.foldername(name))[1] = 'projects' and (storage.foldername(name))[3] = 'designs'
    and private.has_role('design_vendor'));

-- ---------------------------------------------------------------- الصلاحيات
alter table public.warehouse_items enable row level security;
alter table public.needs enable row level security;
alter table public.design_requests enable row level security;
alter table public.design_events enable row level security;

create policy warehouse_items_read on public.warehouse_items for select to authenticated using (private.is_internal());
create policy needs_read on public.needs for select to authenticated
  using (private.can_view_project(project_id) or private.has_role('warehouse_manager'));
create policy design_requests_read on public.design_requests for select to authenticated
  using (private.can_view_design(project_id));
create policy design_events_read on public.design_events for select to authenticated
  using (private.can_view_design(project_id));

revoke all on public.warehouse_items, public.needs, public.design_requests, public.design_events from anon;
grant select on public.warehouse_items, public.needs, public.design_requests, public.design_events to authenticated;

revoke execute on all functions in schema private from public, anon;
revoke execute on function private.wh_available(uuid) from authenticated;
revoke execute on function private.design_word(int) from authenticated;
revoke execute on function private.check_first_meeting_needs(uuid) from authenticated;
grant execute on function private.can_manage_warehouse() to authenticated;
grant execute on function private.can_process_needs(uuid) to authenticated;
grant execute on function private.can_view_design(uuid) to authenticated;

revoke execute on function public.warehouse_stock() from public, anon;
revoke execute on function public.save_warehouse_item(uuid, text, text, text, int, text, boolean) from public, anon;
revoke execute on function public.request_need(uuid, public.committee, text, int, text, uuid, text, text, uuid) from public, anon;
revoke execute on function public.process_need(uuid, text, numeric, text, uuid) from public, anon;
revoke execute on function public.cancel_need(uuid) from public, anon;
revoke execute on function public.request_design(uuid, public.committee, text, text, uuid, text, date, boolean, int, text, text, text) from public, anon;
revoke execute on function public.set_design_status(uuid, int, text) from public, anon;
revoke execute on function public.add_design_note(uuid, text) from public, anon;
revoke execute on function public.add_design_file(uuid, text, text) from public, anon;
revoke execute on function public.cancel_design(uuid) from public, anon;
grant execute on function public.warehouse_stock() to authenticated;
grant execute on function public.save_warehouse_item(uuid, text, text, text, int, text, boolean) to authenticated;
grant execute on function public.request_need(uuid, public.committee, text, int, text, uuid, text, text, uuid) to authenticated;
grant execute on function public.process_need(uuid, text, numeric, text, uuid) to authenticated;
grant execute on function public.cancel_need(uuid) to authenticated;
grant execute on function public.request_design(uuid, public.committee, text, text, uuid, text, date, boolean, int, text, text, text) to authenticated;
grant execute on function public.set_design_status(uuid, int, text) to authenticated;
grant execute on function public.add_design_note(uuid, text) to authenticated;
grant execute on function public.add_design_file(uuid, text, text) to authenticated;
grant execute on function public.cancel_design(uuid) to authenticated;
