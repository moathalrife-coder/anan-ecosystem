-- =====================================================================
-- المرحلة 6 (ب): الملف التسويقي وإخراجه، ومستندات المشروع
-- البطاقة نفسها تُقرأ من المقترح المعتمد (لا جدول جديد لها).
-- =====================================================================

-- ---------------------------------------------------------------- الملف التسويقي
create table public.marketing_files (
  project_id         uuid primary key references public.projects (id) on delete cascade,
  section            public.section not null,
  tagline            text check (tagline is null or length(tagline) <= 120),
  goals              jsonb not null default '[]'::jsonb check (jsonb_typeof(goals) = 'array'),
  activities         jsonb not null default '[]'::jsonb check (jsonb_typeof(activities) = 'array'),
  has_guests         boolean,
  guests             jsonb not null default '[]'::jsonb check (jsonb_typeof(guests) = 'array'),      -- [{name, bio, photo}]
  visits             jsonb not null default '[]'::jsonb check (jsonb_typeof(visits) = 'array'),      -- [{name, note, photo}]
  destination        jsonb check (destination is null or jsonb_typeof(destination) = 'object'),     -- {city, note, photo}
  team               jsonb not null default '[]'::jsonb check (jsonb_typeof(team) = 'array'),        -- [{user_id, role, bio, photo}]
  price              numeric(10, 2) check (price is null or price >= 0),
  old_price          numeric(10, 2) check (old_price is null or old_price >= 0),
  discount_until     date,
  reg_from           date,
  reg_to             date,
  seats              int check (seats is null or seats between 1 and 100000),
  store_url          text check (store_url is null or store_url ~ '^https://'),
  extras             jsonb not null default '[]'::jsonb check (jsonb_typeof(extras) = 'array'),     -- [{title, kind}]
  output             text check (output in ('auto', 'designer', 'both')),
  design_request_id  uuid references public.design_requests (id) on delete set null,
  completed_at       timestamptz,
  updated_by         uuid references public.profiles (id),
  updated_at         timestamptz not null default now()
);
create trigger marketing_files_section before insert or update on public.marketing_files
  for each row execute function private.team_member_section();
create trigger marketing_files_touch before update on public.marketing_files
  for each row execute function private.touch_updated_at();

-- المشروع رحلة؟ (نوعه يطلب الوجهة في الملف التسويقي)
create function private.project_is_trip(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select 'الوجهة في الملف التسويقي' = any (t.options)
                     from public.projects p join public.project_types t on t.id = p.type_id where p.id = pid), false)
$$;

-- العناصر المطلوبة الناقصة (فارغة = الملف مكتمل)
create function private.marketing_missing(pid uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare m public.marketing_files; pr public.projects; v text[] := '{}';
begin
  select * into pr from public.projects where id = pid;
  select * into m from public.marketing_files where project_id = pid;
  if m.project_id is null then
    m.goals := '[]'; m.activities := '[]'; m.guests := '[]'; m.visits := '[]'; m.team := '[]';
  end if;
  if length(btrim(coalesce(m.tagline, ''))) < 3 then v := v || 'name'::text; end if;
  if jsonb_array_length(m.goals) = 0 then v := v || 'goals'::text; end if;
  if jsonb_array_length(m.activities) = 0 then v := v || 'acts'::text; end if;
  if coalesce(m.has_guests, false) and (jsonb_array_length(m.guests) = 0 or exists (
       select 1 from jsonb_array_elements(m.guests) g
        where coalesce(g->>'name', '') = '' or coalesce(g->>'bio', '') = '' or coalesce(g->>'photo', '') = '')) then
    v := v || 'guests'::text;
  end if;
  if exists (select 1 from jsonb_array_elements(m.visits) x where coalesce(x->>'name', '') = '' or coalesce(x->>'photo', '') = '') then
    v := v || 'visits'::text;
  end if;
  if private.project_is_trip(pid) and (coalesce(m.destination->>'city', '') = '' or coalesce(m.destination->>'note', '') = '') then
    v := v || 'dest'::text;
  end if;
  if not exists (select 1 from public.meetings mt where mt.project_id = pid) then v := v || 'dates'::text; end if;
  -- قائد المشروع وقائد المرحلة: صورة ونبذة لكل منهما
  if exists (select 1 from unnest(array[pr.leader_id, pr.stage_leader_id]) u(id)
              where u.id is not null and not exists (
                select 1 from jsonb_array_elements(m.team) t
                 where t->>'user_id' = u.id::text and coalesce(t->>'bio', '') <> '' and coalesce(t->>'photo', '') <> ''))
     or exists (select 1 from jsonb_array_elements(m.team) t where coalesce(t->>'bio', '') = '' or coalesce(t->>'photo', '') = '') then
    v := v || 'team'::text;
  end if;
  if coalesce(m.price, 0) <= 0 or m.reg_from is null or m.reg_to is null or coalesce(m.seats, pr.target_count, 0) <= 0 then
    v := v || 'reg'::text;
  end if;
  if coalesce((select o.contact_phone from public.organization o), '') = '' then v := v || 'contact'::text; end if;
  return v;
end $$;

-- حالة الملف: الناقص، وهل المشروع رحلة
create function public.marketing_status(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_view_project(p_project) then
    raise exception 'المشروع خارج نطاقك' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object('missing', to_jsonb(private.marketing_missing(p_project)), 'trip', private.project_is_trip(p_project));
end $$;

create function private.marketing_photo_ok(pid uuid, p text) returns boolean
language sql immutable set search_path = '' as $$
  select p is null or p = '' or (p like 'projects/' || pid || '/marketing/%' and length(p) <= 300)
$$;

create function private.clip(t text, n int) returns text
language sql immutable set search_path = '' as $$
  select nullif(left(btrim(coalesce(t, '')), n), '')
$$;

-- حفظ عنصر من الملف التسويقي
create function public.save_marketing(p_project uuid, p_key text, p_value jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; m public.marketing_files; v_missing text[]; x jsonb; v_arr jsonb := '[]'::jsonb;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'يكمل الملف التسويقي قائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if pr.status <> 'active' then
    raise exception 'المشروع ليس قائماً' using errcode = 'check_violation';
  end if;
  insert into public.marketing_files (project_id, section) values (p_project, pr.section) on conflict do nothing;
  select * into m from public.marketing_files where project_id = p_project for update;

  if p_key = 'name' then
    m.tagline := private.clip(p_value->>'tagline', 120);
  elsif p_key in ('goals', 'acts') then
    if jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 12 then
      raise exception 'قائمة غير صالحة' using errcode = 'check_violation';
    end if;
    select coalesce(jsonb_agg(to_jsonb(private.clip(e, 300))), '[]') into v_arr
      from jsonb_array_elements_text(p_value) e where private.clip(e, 300) is not null;
    if p_key = 'goals' then m.goals := v_arr; else m.activities := v_arr; end if;
  elsif p_key = 'guests' then
    if jsonb_typeof(p_value->'list') <> 'array' or jsonb_array_length(p_value->'list') > 12 then
      raise exception 'قائمة غير صالحة' using errcode = 'check_violation';
    end if;
    m.has_guests := (p_value->>'has')::boolean;
    for x in select * from jsonb_array_elements(p_value->'list') loop
      if not private.marketing_photo_ok(p_project, x->>'photo') then raise exception 'مسار الصورة غير صالح' using errcode = 'check_violation'; end if;
      v_arr := v_arr || jsonb_build_object('name', private.clip(x->>'name', 120), 'bio', private.clip(x->>'bio', 300), 'photo', nullif(x->>'photo', ''));
    end loop;
    m.guests := case when m.has_guests then v_arr else '[]'::jsonb end;
  elsif p_key = 'visits' then
    if jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 12 then
      raise exception 'قائمة غير صالحة' using errcode = 'check_violation';
    end if;
    for x in select * from jsonb_array_elements(p_value) loop
      if not private.marketing_photo_ok(p_project, x->>'photo') then raise exception 'مسار الصورة غير صالح' using errcode = 'check_violation'; end if;
      v_arr := v_arr || jsonb_build_object('name', private.clip(x->>'name', 120), 'note', private.clip(x->>'note', 300), 'photo', nullif(x->>'photo', ''));
    end loop;
    m.visits := v_arr;
  elsif p_key = 'dest' then
    if not private.marketing_photo_ok(p_project, p_value->>'photo') then raise exception 'مسار الصورة غير صالح' using errcode = 'check_violation'; end if;
    m.destination := jsonb_build_object('city', private.clip(p_value->>'city', 120), 'note', private.clip(p_value->>'note', 500),
                                        'photo', nullif(p_value->>'photo', ''));
  elsif p_key = 'team' then
    if jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 12 then
      raise exception 'قائمة غير صالحة' using errcode = 'check_violation';
    end if;
    for x in select * from jsonb_array_elements(p_value) loop
      if not private.marketing_photo_ok(p_project, x->>'photo') then raise exception 'مسار الصورة غير صالح' using errcode = 'check_violation'; end if;
      if private.try_uuid(x->>'user_id') is null or not (
           private.try_uuid(x->>'user_id') in (pr.leader_id, pr.stage_leader_id)
        or exists (select 1 from public.team_members tm where tm.project_id = p_project and tm.user_id = private.try_uuid(x->>'user_id'))) then
        raise exception 'الطاقم من فريق المشروع' using errcode = 'check_violation';
      end if;
      v_arr := v_arr || jsonb_build_object('user_id', x->>'user_id', 'role', private.clip(x->>'role', 80),
                                           'bio', private.clip(x->>'bio', 300), 'photo', nullif(x->>'photo', ''));
    end loop;
    m.team := v_arr;
  elsif p_key = 'reg' then
    m.price := nullif(p_value->>'price', '')::numeric;
    m.old_price := nullif(p_value->>'old_price', '')::numeric;
    m.discount_until := nullif(p_value->>'discount_until', '')::date;
    m.reg_from := nullif(p_value->>'reg_from', '')::date;
    m.reg_to := nullif(p_value->>'reg_to', '')::date;
    m.seats := nullif(p_value->>'seats', '')::int;
    m.store_url := private.clip(p_value->>'store_url', 300);
    if m.old_price is not null and (m.price is null or m.old_price <= m.price) then
      raise exception 'السعر قبل الخصم أعلى من السعر بعده' using errcode = 'check_violation';
    end if;
    if m.old_price is null then m.discount_until := null; end if;
    if m.reg_from is not null and m.reg_to is not null and m.reg_to < m.reg_from then
      raise exception 'نهاية التسجيل بعد بدايته' using errcode = 'check_violation';
    end if;
  elsif p_key = 'extras' then
    if jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 12 then
      raise exception 'قائمة غير صالحة' using errcode = 'check_violation';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('title', private.clip(e->>'title', 200), 'kind', private.clip(e->>'kind', 40))), '[]') into v_arr
      from jsonb_array_elements(p_value) e where private.clip(e->>'title', 200) is not null;
    m.extras := v_arr;
  else
    raise exception 'عنصر غير معروف' using errcode = 'check_violation';
  end if;

  update public.marketing_files set tagline = m.tagline, goals = m.goals, activities = m.activities, has_guests = m.has_guests,
         guests = m.guests, visits = m.visits, destination = m.destination, team = m.team, price = m.price, old_price = m.old_price,
         discount_until = m.discount_until, reg_from = m.reg_from, reg_to = m.reg_to, seats = m.seats, store_url = m.store_url,
         extras = m.extras, updated_by = private.effective_uid()
   where project_id = p_project;

  v_missing := private.marketing_missing(p_project);
  if cardinality(v_missing) = 0 and m.completed_at is null then
    update public.marketing_files set completed_at = now() where project_id = p_project;
    perform private.fire_event(p_project, 'marketing.complete');
    perform private.write_audit('marketing.complete', 'projects', p_project::text, '{}'::jsonb);
  elsif cardinality(v_missing) > 0 and m.completed_at is not null then
    update public.marketing_files set completed_at = null where project_id = p_project;
  end if;
  return jsonb_build_object('missing', to_jsonb(v_missing));
end $$;

-- إخراج الملف: تلقائي، أو لماي اي (طلب تصميم بكل البيانات)، أو الاثنين
create function public.set_marketing_output(p_project uuid, p_mode text, p_details text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; m public.marketing_files; d public.design_requests; v_req uuid;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_edit_project(p_project) then
    raise exception 'يخرج الملف قائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if p_mode not in ('auto', 'designer', 'both') then
    raise exception 'اختر طريقة الإخراج' using errcode = 'check_violation';
  end if;
  if cardinality(private.marketing_missing(p_project)) > 0 then
    raise exception 'أكمل عناصر الملف المطلوبة أولاً' using errcode = 'check_violation';
  end if;
  select * into m from public.marketing_files where project_id = p_project for update;
  v_req := m.design_request_id;
  if p_mode in ('designer', 'both') then
    select * into d from public.design_requests where id = v_req;
    if d.id is null or d.cancelled then
      insert into public.design_requests (project_id, project_name, committee, title, kind, details, created_by)
      values (p_project, pr.name, 'media', 'الملف التسويقي: ' || pr.name, 'ملف تسويقي', left(p_details, 3000), private.effective_uid())
      returning id into v_req;
      perform private.notify_role('design_vendor', null, null, 'design.new', 'طلب تصميم جديد: الملف التسويقي',
                                  pr.name, '/needs?tab=designs&d=' || v_req);
    elsif d.status < 3 then
      update public.design_requests set details = left(p_details, 3000) where id = v_req;
      insert into public.design_events (request_id, project_id, kind, body, by_user)
      values (v_req, p_project, 'note', 'حُدّثت بيانات الملف التسويقي', private.effective_uid());
    end if;
  end if;
  update public.marketing_files set output = p_mode, design_request_id = v_req where project_id = p_project;
  perform private.write_audit('marketing.output', 'projects', p_project::text, jsonb_build_object('mode', p_mode));
  return v_req;
end $$;

alter table public.marketing_files enable row level security;
create policy marketing_files_read on public.marketing_files for select to authenticated
  using (private.can_view_project(project_id));

-- ---------------------------------------------------------------- مستندات المشروع
create table public.project_documents (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects (id) on delete cascade,
  section      public.section not null,
  folder       text not null check (folder in ('contracts', 'letters', 'designs', 'quotes', 'minutes', 'reports', 'other')),
  name         text not null check (length(btrim(name)) between 2 and 150),
  file_path    text not null unique,
  file_name    text not null check (length(file_name) <= 200),
  size_bytes   bigint check (size_bytes is null or size_bytes >= 0),
  visibility   text not null default 'team' check (visibility in ('team', 'leadership', 'leaders')),
  expires_on   date,
  previous_id  uuid references public.project_documents (id) on delete set null,
  superseded   boolean not null default false,
  uploaded_by  uuid references public.profiles (id),
  created_at   timestamptz not null default now(),
  removed_at   timestamptz,
  removed_by   uuid references public.profiles (id)
);
create index project_documents_idx on public.project_documents (project_id, folder) where removed_at is null;
create trigger project_documents_section before insert or update on public.project_documents
  for each row execute function private.team_member_section();

-- القيادة: قائد المشروع، ومسؤولو اللجان، ومن فوقهم
create function private.is_project_leadership(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_project(pid)
      or exists (select 1 from public.projects p where p.id = pid and (private.is_admin_in(p.section) or p.leader_id = private.effective_uid()))
      or exists (select 1 from public.team_members tm where tm.project_id = pid and tm.user_id = private.effective_uid() and tm.is_head)
$$;

create function private.can_view_document(pid uuid, vis text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case vis
    when 'team' then private.can_view_project(pid)
    when 'leadership' then private.is_project_leadership(pid)
    when 'leaders' then private.can_edit_project(pid)
                     or exists (select 1 from public.projects p where p.id = pid and private.is_admin_in(p.section))
    else false end
$$;

create function private.document_editable(p_id uuid) returns public.project_documents
language plpgsql stable security definer set search_path = '' as $$
declare d public.project_documents;
begin
  select * into d from public.project_documents where id = p_id and removed_at is null;
  if not found or not private.can_view_document(d.project_id, d.visibility) then
    raise exception 'المستند غير موجود' using errcode = 'check_violation';
  end if;
  if d.superseded then
    raise exception 'هذه نسخة سابقة' using errcode = 'check_violation';
  end if;
  if not (d.uploaded_by = private.effective_uid() or private.can_edit_project(d.project_id)) then
    raise exception 'يعدّل المستند من رفعه أو قائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  return d;
end $$;

create function private.document_checks(pid uuid, p_folder text, p_name text, p_vis text, p_path text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_folder not in ('contracts', 'letters', 'designs', 'quotes', 'minutes', 'reports', 'other') then
    raise exception 'اختر المجلد' using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'اكتب اسم المستند' using errcode = 'check_violation';
  end if;
  if p_vis not in ('team', 'leadership', 'leaders') then
    raise exception 'اختر من يرى المستند' using errcode = 'check_violation';
  end if;
  if not private.can_view_document(pid, p_vis) then
    raise exception 'لا تختر مستوى رؤية أعلى من صلاحيتك' using errcode = 'check_violation';
  end if;
  if p_path is not null and p_path not like 'docs/' || pid || '/%' then
    raise exception 'مسار الملف غير صالح' using errcode = 'check_violation';
  end if;
end $$;

create function public.add_document(p_project uuid, p_folder text, p_name text, p_path text, p_file_name text,
                                    p_size bigint, p_vis text, p_expires date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.is_project_leadership(p_project) then
    raise exception 'يرفع المستندات قائد المشروع ومسؤولو اللجان ومن فوقهم' using errcode = 'insufficient_privilege';
  end if;
  perform private.document_checks(p_project, p_folder, p_name, p_vis, p_path);
  insert into public.project_documents (project_id, folder, name, file_path, file_name, size_bytes, visibility, expires_on, uploaded_by)
  values (p_project, p_folder, btrim(p_name), p_path, left(coalesce(p_file_name, 'ملف'), 200), p_size, p_vis, p_expires, private.effective_uid())
  returning id into v_id;
  perform private.write_audit('document.add', 'project_documents', v_id::text,
    jsonb_build_object('project', p_project, 'name', btrim(p_name), 'folder', p_folder, 'visibility', p_vis));
  return v_id;
end $$;

-- تعديل البيانات (الاسم والمجلد والرؤية والانتهاء) دون الملف
create function public.update_document(p_id uuid, p_folder text, p_name text, p_vis text, p_expires date) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.project_documents;
begin
  d := private.document_editable(p_id);
  perform private.document_checks(d.project_id, p_folder, p_name, p_vis, null);
  update public.project_documents set folder = p_folder, name = btrim(p_name), visibility = p_vis, expires_on = p_expires where id = p_id;
  perform private.write_audit('document.update', 'project_documents', p_id::text,
    jsonb_build_object('before', jsonb_build_object('name', d.name, 'folder', d.folder, 'visibility', d.visibility, 'expires_on', d.expires_on),
                       'after', jsonb_build_object('name', btrim(p_name), 'folder', p_folder, 'visibility', p_vis, 'expires_on', p_expires)));
end $$;

-- استبدال الملف بنسخة أحدث: السابقة تبقى في سجل النسخ
create function public.replace_document(p_id uuid, p_path text, p_file_name text, p_size bigint, p_expires date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare d public.project_documents; v_id uuid;
begin
  d := private.document_editable(p_id);
  perform private.document_checks(d.project_id, d.folder, d.name, d.visibility, p_path);
  update public.project_documents set superseded = true where id = p_id;
  insert into public.project_documents (project_id, folder, name, file_path, file_name, size_bytes, visibility, expires_on, previous_id, uploaded_by)
  values (d.project_id, d.folder, d.name, p_path, left(coalesce(p_file_name, 'ملف'), 200), p_size, d.visibility, p_expires, p_id, private.effective_uid())
  returning id into v_id;
  perform private.write_audit('document.replace', 'project_documents', v_id::text, jsonb_build_object('previous', p_id, 'name', d.name));
  return v_id;
end $$;

-- الحذف يخفي المستند ونسخه، والملف يبقى محفوظاً للتدقيق
create function public.remove_document(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.project_documents;
begin
  d := private.document_editable(p_id);
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'اكتب سبب الحذف' using errcode = 'check_violation';
  end if;
  with recursive chain as (
    select id, previous_id from public.project_documents where id = p_id
    union all
    select x.id, x.previous_id from public.project_documents x join chain c on x.id = c.previous_id
  )
  update public.project_documents set removed_at = now(), removed_by = private.effective_uid() where id in (select id from chain);
  perform private.write_audit('document.remove', 'project_documents', p_id::text, jsonb_build_object('name', d.name), btrim(p_reason));
end $$;

alter table public.project_documents enable row level security;
create policy project_documents_read on public.project_documents for select to authenticated
  using (removed_at is null and private.can_view_document(project_id, visibility));

-- الملفات في docs/<المشروع>/… : الرفع للقيادة، والقراءة لمن يرى المستند
create policy project_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'docs'
    and private.is_project_leadership(private.try_uuid((storage.foldername(name))[2])));
create policy project_docs_read on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'docs'
    and exists (select 1 from public.project_documents d
                 where d.file_path = name and d.removed_at is null and private.can_view_document(d.project_id, d.visibility)));

-- ---------------------------------------------------------------- الصلاحيات
grant select on public.marketing_files, public.project_documents to authenticated;
grant execute on function private.project_is_trip(uuid) to authenticated;
grant execute on function private.is_project_leadership(uuid) to authenticated;
grant execute on function private.can_view_document(uuid, text) to authenticated;
revoke execute on function private.marketing_missing(uuid) from public, anon, authenticated;
revoke execute on function private.document_editable(uuid) from public, anon, authenticated;
revoke execute on function private.document_checks(uuid, text, text, text, text) from public, anon, authenticated;

revoke execute on function public.marketing_status(uuid) from public, anon;
revoke execute on function public.save_marketing(uuid, text, jsonb) from public, anon;
revoke execute on function public.set_marketing_output(uuid, text, text) from public, anon;
revoke execute on function public.add_document(uuid, text, text, text, text, bigint, text, date) from public, anon;
revoke execute on function public.update_document(uuid, text, text, text, date) from public, anon;
revoke execute on function public.replace_document(uuid, text, text, bigint, date) from public, anon;
revoke execute on function public.remove_document(uuid, text) from public, anon;
grant execute on function public.marketing_status(uuid) to authenticated;
grant execute on function public.save_marketing(uuid, text, jsonb) to authenticated;
grant execute on function public.set_marketing_output(uuid, text, text) to authenticated;
grant execute on function public.add_document(uuid, text, text, text, text, bigint, text, date) to authenticated;
grant execute on function public.update_document(uuid, text, text, text, date) to authenticated;
grant execute on function public.replace_document(uuid, text, text, bigint, date) to authenticated;
grant execute on function public.remove_document(uuid, text) to authenticated;
