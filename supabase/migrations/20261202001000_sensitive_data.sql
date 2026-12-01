-- =====================================================================
-- v0.41.0 — البيانات الحساسة للمشرفين (ملف التسليم §4)
--
-- الحقول: رقم الهوية، الآيبان، رقم الجواز، تاريخ الميلاد، وصور الوثائق.
-- * يعبّئها صاحبها بنفسه من «بياناتي» (بحسابه، لا وهو داخل بحساب غيره).
-- * يعرضها: صاحبها، والإدارة العليا، ومدير المشاريع، ومن مُنح «البيانات الحساسة للمشرفين»،
--   داخل القسم نفسه فقط.
-- * تُحفظ مشفّرة (pgcrypto) بمفتاح في خزنة Supabase (vault)، ولا يُقرأ الجدول مباشرة أبداً.
-- * كل فتح لبيانات شخص آخر يُسجَّل في سجل التدقيق باسم من فتحها.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- المفتاح يُنشأ مرة واحدة في الخزنة، ولا يظهر في الكود ولا في الجداول
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'anan_sensitive_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'anan_sensitive_key',
                                'مفتاح تشفير البيانات الحساسة للمشرفين');
  end if;
end $$;

create function private.sensitive_key() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'anan_sensitive_key' limit 1
$$;
revoke execute on function private.sensitive_key() from public, anon, authenticated;

create table public.supervisor_sensitive (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  data        bytea not null,                  -- JSON مشفّر: national_id, iban, passport, birth_date
  docs        jsonb not null default '[]',     -- صور الوثائق: [{kind, path, name, at}] (المسار فقط)
  updated_by  uuid references public.profiles (id),
  updated_at  timestamptz not null default now()
);
-- لا قواعد قراءة ولا كتابة: الوصول عبر الدوال أدناه فقط
alter table public.supervisor_sensitive enable row level security;
revoke all on public.supervisor_sensitive from public, anon, authenticated;

-- من يرى بيانات شخص
create function private.can_see_sensitive(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select target is not null and (
       target = private.effective_uid()
    or (private.shares_section(private.effective_uid(), target) and (
          private.has_role('top_management') or private.has_role('project_manager')
       or (private.is_internal() and private.has_grant('supervisor_sensitive_data')))))
$$;
revoke execute on function private.can_see_sensitive(uuid) from public, anon;
grant execute on function private.can_see_sensitive(uuid) to authenticated;

create function private.sensitive_decrypt(d bytea) returns jsonb
language sql stable security definer set search_path = '' as $$
  select extensions.pgp_sym_decrypt(d, private.sensitive_key())::jsonb
$$;
revoke execute on function private.sensitive_decrypt(bytea) from public, anon, authenticated;

-- الآيبان السعودي: SA + 22 رقماً، وخانتا التحقق صحيحتان (mod 97)
create function private.valid_sa_iban(v text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare r text;
begin
  if v !~ '^SA[0-9]{22}$' then return false; end if;
  -- نقل أول أربعة رموز للنهاية، وS = 28 و A = 10
  r := substr(v, 5) || '2810' || substr(v, 3, 2);
  return (r::numeric % 97) = 1;
end $$;

-- ---------------------------------------------------------------------
-- القراءة: صاحبها ومن يحق له، ويُسجَّل الفتح
-- ---------------------------------------------------------------------
create function public.sensitive_of(p_user uuid)
returns table (national_id text, iban text, passport text, birth_date date, docs jsonb, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare s public.supervisor_sensitive; d jsonb; v_name text;
begin
  if not private.can_see_sensitive(p_user) then
    raise exception 'لا تملك عرض هذه البيانات' using errcode = 'insufficient_privilege';
  end if;
  select * into s from public.supervisor_sensitive where user_id = p_user;
  if p_user is distinct from auth.uid() then
    select full_name into v_name from public.profiles where id = p_user;
    perform private.write_audit('sensitive.view', 'supervisor_sensitive', p_user::text,
      jsonb_build_object('person', v_name, 'filled', s.user_id is not null));
  end if;
  if s.user_id is null then return; end if;
  d := private.sensitive_decrypt(s.data);
  return query select d ->> 'national_id', d ->> 'iban', d ->> 'passport',
                      (d ->> 'birth_date')::date, s.docs, s.updated_at;
end $$;
revoke execute on function public.sensitive_of(uuid) from public, anon;
grant execute on function public.sensitive_of(uuid) to authenticated;

-- اكتمال البيانات (بلا قيم ولا تسجيل): لمن يحق له العرض، لمتابعة من لم يعبّئ بعد
create function public.sensitive_status()
returns table (user_id uuid, filled int, docs int)
language sql stable security definer set search_path = '' as $$
  select s.user_id,
         (select count(*)::int from jsonb_each_text(private.sensitive_decrypt(s.data)) e where coalesce(e.value, '') <> ''),
         jsonb_array_length(s.docs)
    from public.supervisor_sensitive s
   where private.can_see_sensitive(s.user_id)
$$;
revoke execute on function public.sensitive_status() from public, anon;
grant execute on function public.sensitive_status() to authenticated;

-- ---------------------------------------------------------------------
-- الكتابة: صاحبها فقط، بحسابه
-- ---------------------------------------------------------------------
create function private.assert_own_sensitive() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.on_behalf_of() is not null or not private.is_internal() then
    raise exception 'يعبّئ بياناته صاحبها بحسابه' using errcode = 'insufficient_privilege';
  end if;
  return auth.uid();
end $$;
revoke execute on function private.assert_own_sensitive() from public, anon, authenticated;

create function public.save_sensitive(p_national_id text, p_iban text, p_passport text, p_birth_date date)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.assert_own_sensitive();
  v_id text := nullif(regexp_replace(coalesce(p_national_id, ''), '\s', '', 'g'), '');
  v_iban text := nullif(upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g')), '');
  v_pass text := nullif(upper(regexp_replace(coalesce(p_passport, ''), '\s', '', 'g')), '');
  v_old jsonb; v_new jsonb; v_changed text[];
begin
  if v_id is not null and v_id !~ '^[12][0-9]{9}$' then
    raise exception 'رقم الهوية 10 أرقام يبدأ بـ1 أو 2' using errcode = 'check_violation';
  end if;
  if v_iban is not null and not private.valid_sa_iban(v_iban) then
    raise exception 'الآيبان غير صحيح. يبدأ بـSA ويتبعه 22 رقماً' using errcode = 'check_violation';
  end if;
  if v_pass is not null and v_pass !~ '^[A-Z0-9]{5,12}$' then
    raise exception 'رقم الجواز حروف إنجليزية وأرقام (5 إلى 12)' using errcode = 'check_violation';
  end if;
  if p_birth_date is not null and (p_birth_date < date '1930-01-01' or p_birth_date > current_date - interval '10 years') then
    raise exception 'تاريخ الميلاد غير صحيح' using errcode = 'check_violation';
  end if;

  v_new := jsonb_build_object('national_id', v_id, 'iban', v_iban, 'passport', v_pass, 'birth_date', p_birth_date);
  select private.sensitive_decrypt(data) into v_old from public.supervisor_sensitive where user_id = v_uid;
  select coalesce(array_agg(k), '{}') into v_changed
    from jsonb_object_keys(v_new) k
   where (v_new ->> k) is distinct from (coalesce(v_old, '{}'::jsonb) ->> k);
  if v_old is not null and cardinality(v_changed) = 0 then return; end if;

  insert into public.supervisor_sensitive as s (user_id, data, updated_by)
  values (v_uid, extensions.pgp_sym_encrypt(v_new::text, private.sensitive_key()), v_uid)
  on conflict (user_id) do update set data = excluded.data, updated_by = excluded.updated_by, updated_at = now();

  -- السجل يذكر الحقول التي تغيّرت، لا قيمها
  perform private.write_audit('sensitive.update', 'supervisor_sensitive', v_uid::text,
    jsonb_build_object('fields', v_changed));
end $$;
revoke execute on function public.save_sensitive(text, text, text, date) from public, anon;
grant execute on function public.save_sensitive(text, text, text, date) to authenticated;

-- صور الوثائق: people/<user_id>/<ملف>
create function public.add_sensitive_doc(p_kind text, p_path text, p_name text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.assert_own_sensitive(); v_docs jsonb;
begin
  if p_kind not in ('national_id', 'passport', 'other') then
    raise exception 'نوع الوثيقة غير معروف' using errcode = 'check_violation';
  end if;
  if p_path is null or p_path not like 'people/' || v_uid::text || '/%' or p_path like '%..%' then
    raise exception 'مسار الملف غير صالح' using errcode = 'check_violation';
  end if;
  select docs into v_docs from public.supervisor_sensitive where user_id = v_uid;
  if coalesce(jsonb_array_length(v_docs), 0) >= 10 then
    raise exception 'الحد 10 وثائق. احذف واحدة أولاً' using errcode = 'check_violation';
  end if;
  insert into public.supervisor_sensitive as s (user_id, data, docs, updated_by)
  values (v_uid, extensions.pgp_sym_encrypt('{}', private.sensitive_key()),
          jsonb_build_array(jsonb_build_object('kind', p_kind, 'path', p_path, 'name', left(coalesce(p_name, ''), 120), 'at', now())), v_uid)
  on conflict (user_id) do update
    set docs = s.docs || jsonb_build_array(jsonb_build_object('kind', p_kind, 'path', p_path, 'name', left(coalesce(p_name, ''), 120), 'at', now())),
        updated_by = excluded.updated_by, updated_at = now();
  perform private.write_audit('sensitive.doc_add', 'supervisor_sensitive', v_uid::text, jsonb_build_object('kind', p_kind));
end $$;
revoke execute on function public.add_sensitive_doc(text, text, text) from public, anon;
grant execute on function public.add_sensitive_doc(text, text, text) to authenticated;

create function public.remove_sensitive_doc(p_path text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.assert_own_sensitive();
begin
  update public.supervisor_sensitive
     set docs = coalesce((select jsonb_agg(e) from jsonb_array_elements(docs) e where e ->> 'path' <> p_path), '[]'),
         updated_by = v_uid, updated_at = now()
   where user_id = v_uid and docs @> jsonb_build_array(jsonb_build_object('path', p_path));
  if not found then
    raise exception 'الوثيقة غير موجودة' using errcode = 'check_violation';
  end if;
  perform private.write_audit('sensitive.doc_remove', 'supervisor_sensitive', v_uid::text, '{}'::jsonb);
end $$;
revoke execute on function public.remove_sensitive_doc(text) from public, anon;
grant execute on function public.remove_sensitive_doc(text) to authenticated;

-- ---------------------------------------------------------------------
-- ملفات الوثائق في التخزين
-- ---------------------------------------------------------------------
create policy people_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'people'
    and (storage.foldername(name))[2] = auth.uid()::text
    and private.on_behalf_of() is null and private.is_internal());
create policy people_docs_read on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'people'
    and private.can_see_sensitive(private.try_uuid((storage.foldername(name))[2])));
create policy people_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'people'
    and (storage.foldername(name))[2] = auth.uid()::text and private.on_behalf_of() is null);
