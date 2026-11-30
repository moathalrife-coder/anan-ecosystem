-- =====================================================================
-- منظومة عنان — زر «اقترح» (فكرة معاذ 2026-11-30)
-- أي مستخدم يرسل اقتراحاً أو سؤالاً أو شكوى عن الموقع أو البرامج أو غيرها.
-- يراها مدير المشاريع والإدارة العليا، ويغيّرون حالتها ويردّون، ويصل الرد لصاحبها.
-- «بدون اسمي»: لا يظهر اسم المرسل لأحد في الموقع، ويبقى يتابع حالة اقتراحه.
-- الجدول بلا قراءة مباشرة: كل شيء عبر الدوال حتى لا يظهر صاحب الاقتراح المخفي.
-- =====================================================================

create table public.suggestions (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('suggestion', 'question', 'complaint')),
  topic       text not null check (topic in ('site', 'programs', 'other')),
  body        text not null check (length(btrim(body)) between 5 and 2000),
  anonymous   boolean not null default false,
  created_by  uuid not null references public.profiles (id) on delete cascade,
  status      text not null default 'new' check (status in ('new', 'reviewing', 'done', 'declined')),
  reply       text check (reply is null or length(reply) <= 2000),
  replied_by  uuid references public.profiles (id),
  replied_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index suggestions_created_idx on public.suggestions (created_at desc);
create index suggestions_by_idx on public.suggestions (created_by, created_at desc);
create trigger suggestions_touch before update on public.suggestions
  for each row execute function private.touch_updated_at();

create function private.can_review_suggestions() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role('project_manager') or private.has_role('top_management')
$$;

create function public.submit_suggestion(p_kind text, p_topic text, p_body text, p_anonymous boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_uid uuid := private.effective_uid(); v_kind text;
begin
  if v_uid is null or not private.is_active_user(v_uid) then
    raise exception 'سجّل الدخول أولاً' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_body, ''))) < 5 then
    raise exception 'اكتب اقتراحك' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.suggestions where created_by = v_uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'وصلت حد الإرسال لليوم، جرّب غداً' using errcode = 'check_violation';
  end if;
  insert into public.suggestions (kind, topic, body, anonymous, created_by)
  values (p_kind, p_topic, left(btrim(p_body), 2000), coalesce(p_anonymous, false), v_uid)
  returning id into v_id;
  v_kind := case p_kind when 'question' then 'سؤال' when 'complaint' then 'شكوى' else 'اقتراح' end;
  insert into public.notifications (user_id, kind, title, body, href)
  select distinct ur.user_id, 'suggestion.new', v_kind || ' جديد في صندوق الاقتراحات', left(btrim(p_body), 120), '/suggestions'
    from public.user_roles ur
   where ur.role in ('project_manager', 'top_management') and ur.user_id <> v_uid and private.is_active_user(ur.user_id);
  return v_id;
end $$;

-- ما أرسلته أنا
create function public.my_suggestions()
returns table (id uuid, kind text, topic text, body text, anonymous boolean, status text, reply text, replied_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.kind, s.topic, s.body, s.anonymous, s.status, s.reply, s.replied_at, s.created_at
    from public.suggestions s
   where s.created_by = private.effective_uid()
   order by s.created_at desc
   limit 200
$$;

-- صندوق الاقتراحات لمدير المشاريع والإدارة العليا (الاسم مخفي عند «بدون اسمي»)
create function public.suggestions_inbox()
returns table (id uuid, kind text, topic text, body text, author text, status text, reply text, replier text,
               replied_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.kind, s.topic, s.body, case when s.anonymous then null else a.full_name end, s.status, s.reply, r.full_name,
         s.replied_at, s.created_at
    from public.suggestions s
    left join public.profiles a on a.id = s.created_by
    left join public.profiles r on r.id = s.replied_by
   where private.can_review_suggestions()
   order by (s.status = 'new') desc, s.created_at desc
   limit 1000
$$;

create function public.answer_suggestion(p_id uuid, p_status text, p_reply text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.suggestions; v_reply text := nullif(left(btrim(coalesce(p_reply, '')), 2000), '');
begin
  if not private.can_review_suggestions() then
    raise exception 'الرد لمدير المشاريع والإدارة العليا' using errcode = 'insufficient_privilege';
  end if;
  select * into s from public.suggestions where id = p_id for update;
  if not found then raise exception 'غير موجود' using errcode = 'check_violation'; end if;
  if p_status not in ('new', 'reviewing', 'done', 'declined') then
    raise exception 'حالة غير صحيحة' using errcode = 'check_violation';
  end if;
  update public.suggestions
     set status = p_status,
         reply = coalesce(v_reply, reply),
         replied_by = case when v_reply is not null then private.effective_uid() else replied_by end,
         replied_at = case when v_reply is not null then now() else replied_at end
   where id = p_id;
  if (v_reply is not null and v_reply is distinct from s.reply) or p_status is distinct from s.status then
    perform private.notify(s.created_by, 'suggestion.reply',
      case when v_reply is not null and v_reply is distinct from s.reply then 'وصلك رد على ما أرسلته' else 'تغيّرت حالة ما أرسلته' end,
      left(coalesce(v_reply, s.body), 120), '/suggestions');
  end if;
  perform private.write_audit('suggestion.answer', 'suggestions', p_id::text,
    jsonb_build_object('status', p_status, 'replied', v_reply is not null));
end $$;

alter table public.suggestions enable row level security;
revoke all on public.suggestions from anon, authenticated;

revoke execute on function private.can_review_suggestions() from public, anon;
grant execute on function private.can_review_suggestions() to authenticated;
revoke execute on function public.submit_suggestion(text, text, text, boolean) from public, anon;
revoke execute on function public.my_suggestions() from public, anon;
revoke execute on function public.suggestions_inbox() from public, anon;
revoke execute on function public.answer_suggestion(uuid, text, text) from public, anon;
grant execute on function public.submit_suggestion(text, text, text, boolean) to authenticated;
grant execute on function public.my_suggestions() to authenticated;
grant execute on function public.suggestions_inbox() to authenticated;
grant execute on function public.answer_suggestion(uuid, text, text) to authenticated;
