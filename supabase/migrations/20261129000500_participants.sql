-- =====================================================================
-- منظومة عنان — المرحلة 6 (أ): المشاركون والمجموعات والملف الصحي
-- المشارك يدخل يدوياً أو من ملف (والمتجر لاحقاً)، ويُوزَّع على مجموعة لها مشرف.
-- المكرر والناقص يُعلَّق للمراجعة بدل أن يُضاف مباشرة.
-- الملف الصحي في جدول مستقل بصلاحيات أضيق:
--   الإدارة ومدير المشاريع وقائد المرحلة وقائد المشروع وصاحب منحة «الملف الصحي لكل المشاريع»: كاملاً،
--   مشرف المجموعة: لمجموعته فقط، ولجنة التغذية: الحاجة الغذائية فقط (عمود في المشارك).
-- =====================================================================

-- ---------------------------------------------------------------- المجموعات
create table public.project_groups (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete cascade,
  section        public.section not null,
  name           text not null check (length(btrim(name)) between 1 and 60),
  supervisor_id  uuid references public.profiles (id),
  sort           int not null default 0,
  created_at     timestamptz not null default now()
);
create index project_groups_project_idx on public.project_groups (project_id, sort);
create index project_groups_sup_idx on public.project_groups (supervisor_id) where supervisor_id is not null;
create trigger project_groups_section before insert or update on public.project_groups
  for each row execute function private.team_member_section();

-- ---------------------------------------------------------------- المشاركون
create table public.participants (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete cascade,
  section         public.section not null,
  name            text not null check (length(btrim(name)) between 2 and 120),
  age             smallint check (age is null or age between 3 and 30),
  guardian_name   text check (guardian_name is null or length(guardian_name) <= 120),
  guardian_phone  text check (guardian_phone is null or guardian_phone ~ '^05[0-9]{8}$'),
  pay             text not null default 'pending' check (pay in ('paid', 'pending', 'grant')),
  discount        text check (discount is null or discount in ('full_grant', 'siblings', 'special')),
  discount_note   text check (discount_note is null or length(discount_note) <= 200),
  diet            text check (diet is null or length(diet) <= 200),
  group_id        uuid references public.project_groups (id) on delete set null,
  source          text not null default 'manual' check (source in ('manual', 'import', 'store')),
  store_order_id  text check (store_order_id is null or length(store_order_id) <= 80),
  status          text not null default 'active' check (status in ('active', 'review', 'withdrawn')),
  review          text check (review is null or review in ('duplicate', 'missing')),
  review_of       uuid references public.participants (id) on delete set null,
  withdraw        jsonb,   -- {reason, refund: refund|none|unpaid, amount, method: store|bank, seat: waitlist|vacant, at, by}
  created_by      uuid references public.profiles (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((status = 'review') = (review is not null)),
  check ((status = 'withdrawn') = (withdraw is not null))
);
create index participants_project_idx on public.participants (project_id, status);
create index participants_group_idx on public.participants (group_id) where group_id is not null;
-- مفتاح الشخص عبر المشاريع: الاسم وجوال ولي الأمر
create index participants_person_idx on public.participants (guardian_phone, (lower(btrim(name))));
create trigger participants_section before insert or update on public.participants
  for each row execute function private.team_member_section();
create trigger participants_touch before update on public.participants
  for each row execute function private.touch_updated_at();

-- المجموعة من نفس المشروع
create function private.participant_group_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.group_id is not null and not exists (
    select 1 from public.project_groups g where g.id = new.group_id and g.project_id = new.project_id) then
    raise exception 'المجموعة ليست من هذا المشروع' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger participants_group_check before insert or update of group_id on public.participants
  for each row execute function private.participant_group_check();

-- ---------------------------------------------------------------- الملف الصحي
create table public.participant_health (
  participant_id  uuid primary key references public.participants (id) on delete cascade,
  project_id      uuid not null references public.projects (id) on delete cascade,
  section         public.section not null,
  condition       text check (condition is null or length(condition) <= 300),
  allergy         text check (allergy is null or length(allergy) <= 300),
  meds            text check (meds is null or length(meds) <= 300),
  emergency       text check (emergency is null or length(emergency) <= 120),
  updated_by      uuid references public.profiles (id),
  updated_at      timestamptz not null default now()
);
create index participant_health_project_idx on public.participant_health (project_id);
create trigger participant_health_section before insert or update on public.participant_health
  for each row execute function private.team_member_section();
create trigger participant_health_touch before update on public.participant_health
  for each row execute function private.touch_updated_at();

-- =====================================================================
-- الصلاحيات
-- =====================================================================

-- من يدير المشاركين: مدير المشاريع، وقائد المرحلة في نطاقه، وقائد المشروع
create function private.can_manage_participants(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_project(pid)
$$;

-- عضو لجنة التغذية في المشروع (يرى المشاركين وحاجاتهم الغذائية فقط)
create function private.is_food_member(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members tm
                  where tm.project_id = pid and tm.committee = 'food' and tm.user_id = private.effective_uid())
$$;

-- من يرى المشاركين كلهم
create function private.can_view_all_participants(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
     where p.id = pid and (
          private.is_admin_in(p.section)
       or private.can_edit_project(pid)
       or (private.has_grant('health_all_projects') and private.is_internal())
       or private.is_food_member(pid)))
$$;

-- مشرف المجموعة
create function private.is_group_supervisor(gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select gid is not null and exists (
    select 1 from public.project_groups g where g.id = gid and g.supervisor_id = private.effective_uid())
$$;

-- الملف الصحي كاملاً
create function private.can_view_health(pid uuid, gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
     where p.id = pid and (
          private.is_admin_in(p.section)
       or private.can_edit_project(pid)
       or (private.has_grant('health_all_projects') and private.is_internal())
       or private.is_group_supervisor(gid)))
$$;

create function private.participants_editable(pid uuid) returns public.projects
language plpgsql stable security definer set search_path = '' as $$
declare pr public.projects;
begin
  select * into pr from public.projects where id = pid;
  if not found or not private.can_manage_participants(pid) then
    raise exception 'إدارة المشاركين لقائد المشروع' using errcode = 'insufficient_privilege';
  end if;
  if pr.status <> 'active' then
    raise exception 'المشروع ليس قائماً' using errcode = 'check_violation';
  end if;
  return pr;
end $$;

-- =====================================================================
-- متطلبات الجاهزية
-- =====================================================================
create function private.participants_check(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_target int; v_conf int;
begin
  -- المجموعات موزعة ولكل مجموعة مشرف
  if exists (select 1 from public.participants where project_id = pid and status = 'active')
     and not exists (select 1 from public.participants where project_id = pid and status = 'active' and group_id is null)
     and not exists (select 1 from public.project_groups where project_id = pid and supervisor_id is null) then
    perform private.fire_event(pid, 'groups.assigned');
  end if;
  -- المسجلون المؤكدون 80% من المستهدف
  select target_count into v_target from public.projects where id = pid;
  select count(*) into v_conf from public.participants
   where project_id = pid and status = 'active' and pay in ('paid', 'grant');
  if coalesce(v_target, 0) > 0 and v_conf * 10 >= v_target * 8 then
    perform private.fire_event(pid, 'registrations.target_80');
  end if;
end $$;

-- أصغر مجموعة (للتوزيع التلقائي عند الإضافة)
create function private.smallest_group(pid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select g.id from public.project_groups g
   where g.project_id = pid
   order by (select count(*) from public.participants x where x.group_id = g.id and x.status = 'active'), g.sort
   limit 1
$$;

create function private.norm_name(t text) returns text
language sql immutable set search_path = '' as $$
  select lower(regexp_replace(btrim(coalesce(t, '')), '\s+', ' ', 'g'))
$$;

create function private.health_upsert(p_id uuid, p_project uuid, h jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c text; a text; m text; e text;
begin
  c := nullif(btrim(coalesce(h->>'condition', '')), '');
  a := nullif(btrim(coalesce(h->>'allergy', '')), '');
  m := nullif(btrim(coalesce(h->>'meds', '')), '');
  e := nullif(btrim(coalesce(h->>'emergency', '')), '');
  if c is null and a is null and m is null and e is null then
    delete from public.participant_health where participant_id = p_id;
  else
    insert into public.participant_health (participant_id, project_id, condition, allergy, meds, emergency, updated_by)
    values (p_id, p_project, c, a, m, e, private.effective_uid())
    on conflict (participant_id) do update
      set condition = excluded.condition, allergy = excluded.allergy, meds = excluded.meds,
          emergency = excluded.emergency, updated_by = excluded.updated_by;
  end if;
end $$;

-- =====================================================================
-- المشاركون
-- =====================================================================

-- إضافة أو تعديل مشارك. p_health: {condition, allergy, meds, emergency} أو null لعدم المساس به.
-- الإضافة بلا مجموعة توزّعه على أصغر مجموعة.
create function public.save_participant(
  p_id uuid, p_project uuid, p_name text, p_age int, p_guardian_name text, p_guardian_phone text,
  p_pay text, p_discount text, p_discount_note text, p_diet text, p_group uuid, p_health jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_id uuid; v_old public.participants; v_phone text;
begin
  pr := private.participants_editable(p_project);
  if length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'اكتب اسم المشارك' using errcode = 'check_violation';
  end if;
  v_phone := nullif(regexp_replace(coalesce(p_guardian_phone, ''), '[^0-9]', '', 'g'), '');
  if v_phone is not null and v_phone ~ '^9665[0-9]{8}$' then v_phone := '0' || substr(v_phone, 4); end if;
  if v_phone is not null and v_phone !~ '^05[0-9]{8}$' then
    raise exception 'جوال ولي الأمر يبدأ بـ 05 ومن 10 أرقام' using errcode = 'check_violation';
  end if;
  if p_age is not null and (p_age < 3 or p_age > 30) then
    raise exception 'العمر غير صحيح' using errcode = 'check_violation';
  end if;
  if coalesce(p_pay, '') not in ('paid', 'pending', 'grant') then
    raise exception 'اختر حالة الدفع' using errcode = 'check_violation';
  end if;
  if p_pay = 'grant' and coalesce(p_discount, '') not in ('full_grant', 'siblings', 'special') then
    raise exception 'اختر نوع الإعفاء أو الخصم' using errcode = 'check_violation';
  end if;
  if p_pay = 'grant' and p_discount = 'special' and length(btrim(coalesce(p_discount_note, ''))) < 2 then
    raise exception 'اكتب من وافق على الخصم الخاص' using errcode = 'check_violation';
  end if;

  if p_id is null then
    if v_phone is not null and exists (
      select 1 from public.participants x
       where x.project_id = p_project and x.status <> 'withdrawn' and x.guardian_phone = v_phone
         and private.norm_name(x.name) = private.norm_name(p_name)) then
      raise exception 'مسجّل في المشروع من قبل' using errcode = 'unique_violation';
    end if;
    insert into public.participants (project_id, name, age, guardian_name, guardian_phone, pay, discount, discount_note,
                                     diet, group_id, source, created_by)
    values (p_project, btrim(p_name), p_age, nullif(btrim(p_guardian_name), ''), v_phone, p_pay,
            case when p_pay = 'grant' then p_discount end,
            case when p_pay = 'grant' then nullif(btrim(p_discount_note), '') end,
            nullif(btrim(p_diet), ''), coalesce(p_group, private.smallest_group(p_project)), 'manual', private.effective_uid())
    returning id into v_id;
    perform private.write_audit('participant.add', 'participants', v_id::text,
      jsonb_build_object('project', p_project, 'name', btrim(p_name)), null, pr.section);
  else
    select * into v_old from public.participants where id = p_id and project_id = p_project for update;
    if not found then raise exception 'المشارك غير موجود' using errcode = 'check_violation'; end if;
    update public.participants
       set name = btrim(p_name), age = p_age, guardian_name = nullif(btrim(p_guardian_name), ''), guardian_phone = v_phone,
           pay = p_pay, discount = case when p_pay = 'grant' then p_discount end,
           discount_note = case when p_pay = 'grant' then nullif(btrim(p_discount_note), '') end,
           diet = nullif(btrim(p_diet), ''), group_id = p_group
     where id = p_id returning id into v_id;
    if v_old.pay is distinct from p_pay or v_old.discount is distinct from (case when p_pay = 'grant' then p_discount end) then
      perform private.write_audit('participant.pay', 'participants', v_id::text,
        jsonb_build_object('project', p_project, 'name', btrim(p_name), 'from', v_old.pay, 'to', p_pay, 'discount', p_discount),
        nullif(btrim(p_discount_note), ''), pr.section);
    end if;
  end if;
  if p_health is not null then
    perform private.health_upsert(v_id, p_project, p_health);
  end if;
  perform private.participants_check(p_project);
  return v_id;
end $$;

-- استيراد من ملف. كل صف: {name, age, guardian_name, guardian_phone, pay, diet, condition, allergy, meds, emergency}
-- المكرر (نفس الاسم وجوال ولي الأمر في المشروع أو في الملف نفسه) والناقص (بلا عمر أو جوال) يُعلَّقان للمراجعة.
create function public.import_participants(p_project uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; r jsonb; v_id uuid; v_phone text; v_age int; v_name text; v_pay text;
        v_dup uuid; v_added int := 0; v_review int := 0; v_skipped int := 0; v_h jsonb;
begin
  pr := private.participants_editable(p_project);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'الملف فارغ' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_rows) > 1000 then
    raise exception 'الحد ألف صف في الملف الواحد' using errcode = 'check_violation';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_name := btrim(coalesce(r->>'name', ''));
    if length(v_name) < 2 or length(v_name) > 120 then v_skipped := v_skipped + 1; continue; end if;
    v_phone := nullif(regexp_replace(coalesce(r->>'guardian_phone', ''), '[^0-9]', '', 'g'), '');
    if v_phone ~ '^9665[0-9]{8}$' then v_phone := '0' || substr(v_phone, 4); end if;
    if v_phone ~ '^5[0-9]{8}$' then v_phone := '0' || v_phone; end if;
    if v_phone !~ '^05[0-9]{8}$' then v_phone := null; end if;
    v_age := case when coalesce(r->>'age', '') ~ '^\s*[0-9]{1,2}\s*$' then (btrim(r->>'age'))::int end;
    if v_age is not null and (v_age < 3 or v_age > 30) then v_age := null; end if;
    v_pay := case when r->>'pay' in ('paid', 'pending', 'grant') then r->>'pay' else 'pending' end;
    v_dup := null;
    if v_phone is not null then
      select x.id into v_dup from public.participants x
       where x.project_id = p_project and x.status <> 'withdrawn' and x.guardian_phone = v_phone
         and private.norm_name(x.name) = private.norm_name(v_name)
       order by x.created_at limit 1;
    end if;
    insert into public.participants (project_id, name, age, guardian_name, guardian_phone, pay,
                                     discount, diet, source, status, review, review_of, group_id, created_by)
    values (p_project, v_name, v_age, nullif(btrim(coalesce(r->>'guardian_name', '')), ''), v_phone, v_pay,
            case when v_pay = 'grant' then 'full_grant' end,
            nullif(left(btrim(coalesce(r->>'diet', '')), 200), ''), 'import',
            case when v_dup is not null or v_age is null or v_phone is null then 'review' else 'active' end,
            case when v_dup is not null then 'duplicate' when v_age is null or v_phone is null then 'missing' end,
            v_dup,
            case when v_dup is null and v_age is not null and v_phone is not null then private.smallest_group(p_project) end,
            private.effective_uid())
    returning id into v_id;
    v_h := jsonb_build_object('condition', left(r->>'condition', 300), 'allergy', left(r->>'allergy', 300),
                              'meds', left(r->>'meds', 300), 'emergency', left(r->>'emergency', 120));
    perform private.health_upsert(v_id, p_project, v_h);
    if v_dup is not null or v_age is null or v_phone is null then v_review := v_review + 1; else v_added := v_added + 1; end if;
  end loop;
  perform private.write_audit('participant.import', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'added', v_added, 'review', v_review, 'skipped', v_skipped), null, pr.section);
  perform private.participants_check(p_project);
  return jsonb_build_object('added', v_added, 'review', v_review, 'skipped', v_skipped);
end $$;

-- مراجعة المعلّق: keep (يُضاف كما هو، أو منفصلاً عن المكرر) أو drop (دمج مع الموجود = حذف الجديد)
create function public.resolve_participant(p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.participants; pr public.projects;
begin
  select * into v from public.participants where id = p_id for update;
  if not found then raise exception 'المشارك غير موجود' using errcode = 'check_violation'; end if;
  pr := private.participants_editable(v.project_id);
  if v.status <> 'review' then raise exception 'لا يحتاج مراجعة' using errcode = 'check_violation'; end if;
  if p_action = 'keep' then
    update public.participants set status = 'active', review = null, review_of = null,
           group_id = coalesce(group_id, private.smallest_group(v.project_id))
     where id = p_id;
  elsif p_action = 'drop' then
    delete from public.participants where id = p_id;
  else
    raise exception 'قرار غير معروف' using errcode = 'check_violation';
  end if;
  perform private.write_audit('participant.review_' || p_action, 'participants', p_id::text,
    jsonb_build_object('project', v.project_id, 'name', v.name, 'review', v.review), null, pr.section);
  perform private.participants_check(v.project_id);
end $$;

-- الانسحاب. الاسترداد يصل للمحاسب.
create function public.withdraw_participant(p_id uuid, p_reason text, p_refund text, p_amount numeric, p_method text, p_seat text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v public.participants; pr public.projects; w jsonb;
begin
  select * into v from public.participants where id = p_id for update;
  if not found then raise exception 'المشارك غير موجود' using errcode = 'check_violation'; end if;
  pr := private.participants_editable(v.project_id);
  if v.status <> 'active' then raise exception 'المشارك ليس مسجلاً حالياً' using errcode = 'check_violation'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 2 then raise exception 'اختر سبب الانسحاب' using errcode = 'check_violation'; end if;
  if coalesce(p_refund, '') not in ('refund', 'none', 'unpaid') then
    raise exception 'اختر حالة المبلغ' using errcode = 'check_violation';
  end if;
  if p_refund = 'refund' and (p_amount is null or p_amount <= 0 or p_amount > 100000 or coalesce(p_method, '') not in ('store', 'bank')) then
    raise exception 'اكتب مبلغ الاسترداد وطريقته' using errcode = 'check_violation';
  end if;
  if coalesce(p_seat, '') not in ('waitlist', 'vacant') then
    raise exception 'اختر ما يحصل لمقعده' using errcode = 'check_violation';
  end if;
  w := jsonb_build_object('reason', left(btrim(p_reason), 200), 'refund', p_refund,
                          'amount', case when p_refund = 'refund' then p_amount end,
                          'method', case when p_refund = 'refund' then p_method end,
                          'seat', p_seat, 'at', now(), 'by', private.effective_uid(), 'group', v.group_id);
  update public.participants set status = 'withdrawn', withdraw = w, group_id = null where id = p_id;
  perform private.write_audit('participant.withdraw', 'participants', p_id::text,
    jsonb_build_object('project', v.project_id, 'name', v.name) || w, p_reason, pr.section);
  if p_refund = 'refund' then
    perform private.notify_role('accountant', pr.section, null, 'participant.refund',
      'استرداد لمشارك منسحب: ' || pr.name,
      v.name || ' · ' || p_amount || ' ر.س · ' || case p_method when 'store' then 'عبر المتجر' else 'تحويل بنكي' end,
      '/projects/' || v.project_id || '/participants');
  end if;
  perform private.participants_check(v.project_id);
end $$;

-- التراجع عن الانسحاب
create function public.restore_participant(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.participants; pr public.projects; v_g uuid;
begin
  select * into v from public.participants where id = p_id for update;
  if not found then raise exception 'المشارك غير موجود' using errcode = 'check_violation'; end if;
  pr := private.participants_editable(v.project_id);
  if v.status <> 'withdrawn' then raise exception 'المشارك ليس منسحباً' using errcode = 'check_violation'; end if;
  v_g := (v.withdraw->>'group')::uuid;
  if v_g is not null and not exists (select 1 from public.project_groups g where g.id = v_g) then v_g := null; end if;
  update public.participants set status = 'active', withdraw = null,
         group_id = coalesce(v_g, private.smallest_group(v.project_id))
   where id = p_id;
  perform private.write_audit('participant.restore', 'participants', p_id::text,
    jsonb_build_object('project', v.project_id, 'name', v.name), null, pr.section);
  perform private.participants_check(v.project_id);
end $$;

-- حذف إدخال خاطئ (يدوي أو مستورد) لم يدفع
create function public.delete_participant(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.participants; pr public.projects;
begin
  select * into v from public.participants where id = p_id for update;
  if not found then raise exception 'المشارك غير موجود' using errcode = 'check_violation'; end if;
  pr := private.participants_editable(v.project_id);
  if v.source = 'store' or v.pay = 'paid' then
    raise exception 'من دفع أو سجّل من المتجر يُسجَّل انسحابه بدل الحذف' using errcode = 'check_violation';
  end if;
  delete from public.participants where id = p_id;
  perform private.write_audit('participant.delete', 'participants', p_id::text,
    jsonb_build_object('project', v.project_id, 'name', v.name), null, pr.section);
  perform private.participants_check(v.project_id);
end $$;

-- =====================================================================
-- المجموعات
-- =====================================================================

-- مشرف المجموعة من فريق المشروع
create function private.check_group_supervisor(pid uuid, uid uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if uid is not null and not exists (select 1 from public.team_members tm where tm.project_id = pid and tm.user_id = uid)
     and not exists (select 1 from public.projects p where p.id = pid and p.leader_id = uid) then
    raise exception 'مشرف المجموعة من فريق المشروع' using errcode = 'check_violation';
  end if;
end $$;

create function public.save_group(p_id uuid, p_project uuid, p_name text, p_supervisor uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; v_id uuid; v_old uuid; v_sort int;
begin
  pr := private.participants_editable(p_project);
  if length(btrim(coalesce(p_name, ''))) < 1 then raise exception 'اكتب اسم المجموعة' using errcode = 'check_violation'; end if;
  perform private.check_group_supervisor(p_project, p_supervisor);
  if p_id is null then
    if (select count(*) from public.project_groups where project_id = p_project) >= 40 then
      raise exception 'الحد أربعون مجموعة' using errcode = 'check_violation';
    end if;
    select coalesce(max(sort), 0) + 1 into v_sort from public.project_groups where project_id = p_project;
    insert into public.project_groups (project_id, name, supervisor_id, sort)
    values (p_project, btrim(p_name), p_supervisor, v_sort) returning id into v_id;
  else
    select supervisor_id into v_old from public.project_groups where id = p_id and project_id = p_project for update;
    if not found then raise exception 'المجموعة غير موجودة' using errcode = 'check_violation'; end if;
    update public.project_groups set name = btrim(p_name), supervisor_id = p_supervisor where id = p_id returning id into v_id;
  end if;
  if p_supervisor is not null and p_supervisor is distinct from v_old then
    perform private.notify(p_supervisor, 'group.supervisor', 'صرت مشرف ' || btrim(p_name) || ': ' || pr.name, null,
                           '/projects/' || p_project || '/participants')
     where p_supervisor is distinct from private.effective_uid();
  end if;
  perform private.participants_check(p_project);
  return v_id;
end $$;

create function public.delete_group(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.project_groups;
begin
  select * into g from public.project_groups where id = p_id;
  if not found then raise exception 'المجموعة غير موجودة' using errcode = 'check_violation'; end if;
  perform private.participants_editable(g.project_id);
  delete from public.project_groups where id = p_id;  -- أعضاؤها يبقون بلا مجموعة
  update public.participants set group_id = private.smallest_group(g.project_id)
   where project_id = g.project_id and status = 'active' and group_id is null;
  perform private.participants_check(g.project_id);
end $$;

create function public.move_participant(p_id uuid, p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.participants;
begin
  select * into v from public.participants where id = p_id for update;
  if not found then raise exception 'المشارك غير موجود' using errcode = 'check_violation'; end if;
  perform private.participants_editable(v.project_id);
  if v.status <> 'active' then raise exception 'المشارك ليس مسجلاً حالياً' using errcode = 'check_violation'; end if;
  update public.participants set group_id = p_group where id = p_id;
  perform private.participants_check(v.project_id);
end $$;

-- التوزيع التلقائي يستبدل الحالي. p_plan: [[participant_id, ...], ...] بعدد المجموعات.
-- تُستعمل المجموعات الموجودة بترتيبها (بأسمائها ومشرفيها)، ويُنشأ الناقص ويُحذف الزائد.
create function public.apply_groups(p_project uuid, p_plan jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; n int; k int; v_ids uuid[]; v_g uuid; v_all uuid[]; v_listed uuid[] := '{}';
begin
  pr := private.participants_editable(p_project);
  if jsonb_typeof(p_plan) <> 'array' then raise exception 'توزيع غير صالح' using errcode = 'check_violation'; end if;
  n := jsonb_array_length(p_plan);
  if n < 1 or n > 40 then raise exception 'عدد المجموعات من 1 إلى 40' using errcode = 'check_violation'; end if;
  select array_agg(id order by sort, created_at) into v_ids from public.project_groups where project_id = p_project;
  v_ids := coalesce(v_ids, '{}');
  for k in 1..n loop
    if k > coalesce(array_length(v_ids, 1), 0) then
      insert into public.project_groups (project_id, name, sort) values (p_project, 'المجموعة ' || k, k)
      returning id into v_g;
      v_ids := v_ids || v_g;
    end if;
    update public.project_groups set sort = k where id = v_ids[k];
  end loop;
  -- الزائدة تُحذف
  delete from public.project_groups where project_id = p_project and id <> all (v_ids[1:n]);
  select coalesce(array_agg(id), '{}') into v_all from public.participants where project_id = p_project and status = 'active';
  for k in 1..n loop
    update public.participants set group_id = v_ids[k]
     where project_id = p_project and status = 'active'
       and id in (select (x)::uuid from jsonb_array_elements_text(p_plan->(k - 1)) x);
    select v_listed || coalesce(array_agg((x)::uuid), '{}') into v_listed from jsonb_array_elements_text(p_plan->(k - 1)) x;
  end loop;
  -- من لم يرد في التوزيع يذهب لأصغر مجموعة
  update public.participants set group_id = private.smallest_group(p_project)
   where project_id = p_project and status = 'active' and (group_id is null or not (id = any (v_listed)));
  perform private.write_audit('participant.groups', 'projects', p_project::text,
    jsonb_build_object('name', pr.name, 'groups', n, 'participants', coalesce(array_length(v_all, 1), 0)), null, pr.section);
  perform private.participants_check(p_project);
end $$;

-- برامجه السابقة في عنان (نفس الاسم وجوال ولي الأمر)
create function public.participant_history(p_id uuid)
returns table (project_id uuid, project_name text, group_name text, status text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select x.project_id, pj.name, g.name, x.status, x.created_at
    from public.participants v
    join public.participants x on x.id <> v.id and x.guardian_phone = v.guardian_phone
                               and private.norm_name(x.name) = private.norm_name(v.name) and x.section = v.section
    join public.projects pj on pj.id = x.project_id
    left join public.project_groups g on g.id = x.group_id
   where v.id = p_id and v.guardian_phone is not null and x.status <> 'review'
     and (private.can_view_all_participants(v.project_id) or private.is_group_supervisor(v.group_id))
   order by x.created_at desc
   limit 20
$$;

-- سياق الخطط: عدد المشاركين الفعلي إن بدأ التسجيل، وإلا المستهدف
create or replace function public.plan_context(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pr public.projects; v_goals text; v_team int; v_budget jsonb; v_reg int;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_view_project(p_project) then
    raise exception 'لا تملك صلاحية على هذا المشروع' using errcode = 'insufficient_privilege';
  end if;
  select p.goals, p.budget into v_goals, v_budget from public.proposals p where p.id = pr.proposal_id;
  select count(distinct tm.user_id) into v_team from public.team_members tm where tm.project_id = p_project;
  select count(*) into v_reg from public.participants x where x.project_id = p_project and x.status = 'active';
  return jsonb_build_object('goals', coalesce(v_goals, ''), 'team', coalesce(v_team, 0) + 1,
                            'participants', case when v_reg > 0 then v_reg else coalesce(pr.target_count, 0) end,
                            'registered', v_reg > 0,
                            'prizes_budget', (select coalesce(sum((l->>'amount')::numeric), 0)
                                                from jsonb_array_elements(coalesce(v_budget, '[]'::jsonb)) l
                                               where l->>'name' = 'الجوائز' and jsonb_typeof(l->'amount') = 'number'));
end $$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.project_groups enable row level security;
alter table public.participants enable row level security;
alter table public.participant_health enable row level security;

-- المجموعات: لمن يرى المشروع (الفريق يعرف المجموعات ومشرفيها)
create policy project_groups_read on public.project_groups for select to authenticated
  using (private.can_view_project(project_id));
create policy participants_read on public.participants for select to authenticated
  using (private.can_view_all_participants(project_id)
         or (status <> 'review' and private.is_group_supervisor(group_id)));
create policy participant_health_read on public.participant_health for select to authenticated
  using (private.can_view_health(project_id, (select p.group_id from public.participants p where p.id = participant_id)));

revoke all on public.project_groups, public.participants, public.participant_health from anon;
grant select on public.project_groups, public.participants, public.participant_health to authenticated;

revoke execute on all functions in schema private from public, anon;
revoke execute on function private.participants_check(uuid) from authenticated;
revoke execute on function private.smallest_group(uuid) from authenticated;
revoke execute on function private.health_upsert(uuid, uuid, jsonb) from authenticated;
revoke execute on function private.participants_editable(uuid) from authenticated;
revoke execute on function private.check_group_supervisor(uuid, uuid) from authenticated;
revoke execute on function private.participant_group_check() from authenticated;
grant execute on function private.can_manage_participants(uuid) to authenticated;
grant execute on function private.is_food_member(uuid) to authenticated;
grant execute on function private.can_view_all_participants(uuid) to authenticated;
grant execute on function private.is_group_supervisor(uuid) to authenticated;
grant execute on function private.can_view_health(uuid, uuid) to authenticated;
grant execute on function private.norm_name(text) to authenticated;

revoke execute on function public.save_participant(uuid, uuid, text, int, text, text, text, text, text, text, uuid, jsonb) from public, anon;
revoke execute on function public.import_participants(uuid, jsonb) from public, anon;
revoke execute on function public.resolve_participant(uuid, text) from public, anon;
revoke execute on function public.withdraw_participant(uuid, text, text, numeric, text, text) from public, anon;
revoke execute on function public.restore_participant(uuid) from public, anon;
revoke execute on function public.delete_participant(uuid) from public, anon;
revoke execute on function public.save_group(uuid, uuid, text, uuid) from public, anon;
revoke execute on function public.delete_group(uuid) from public, anon;
revoke execute on function public.move_participant(uuid, uuid) from public, anon;
revoke execute on function public.apply_groups(uuid, jsonb) from public, anon;
revoke execute on function public.participant_history(uuid) from public, anon;
grant execute on function public.save_participant(uuid, uuid, text, int, text, text, text, text, text, text, uuid, jsonb) to authenticated;
grant execute on function public.import_participants(uuid, jsonb) to authenticated;
grant execute on function public.resolve_participant(uuid, text) to authenticated;
grant execute on function public.withdraw_participant(uuid, text, text, numeric, text, text) to authenticated;
grant execute on function public.restore_participant(uuid) to authenticated;
grant execute on function public.delete_participant(uuid) to authenticated;
grant execute on function public.save_group(uuid, uuid, text, uuid) to authenticated;
grant execute on function public.delete_group(uuid) to authenticated;
grant execute on function public.move_participant(uuid, uuid) to authenticated;
grant execute on function public.apply_groups(uuid, jsonb) to authenticated;
grant execute on function public.participant_history(uuid) to authenticated;

-- من سبق له التسجيل في مشروع آخر (للتوزيع: «توزيع الجدد على المجموعات»)
create function public.project_returning(p_project uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select v.id from public.participants v
   where v.project_id = p_project and v.guardian_phone is not null
     and private.can_manage_participants(p_project)
     and exists (select 1 from public.participants x
                  where x.project_id <> v.project_id and x.guardian_phone = v.guardian_phone
                    and private.norm_name(x.name) = private.norm_name(v.name) and x.status <> 'review')
$$;
revoke execute on function public.project_returning(uuid) from public, anon;
grant execute on function public.project_returning(uuid) to authenticated;
