-- =====================================================================
-- v0.42.0 — الأسئلة القبلية والبعدية برابط (ملف التسليم: «تُرسل للمشاركين برابط»)
--
-- * اللجنة تكتب أسئلة الجلسة في خطتها: لكل سؤال خيارات (2 إلى 4) وإجابة صحيحة.
-- * من الجلسة يُفتح «رابط القبلية» ثم «رابط البعدية»، ويُرسلان للمشاركين في مجموعاتهم.
-- * الإجابات بلا أسماء. النتيجة: نسبة الإجابات الصحيحة قبل وبعد، لكل سؤال وللجلسة.
-- * تُحفظ نسخة من الأسئلة عند فتح الرابط؛ وبعد أول إجابة تثبت حتى تبقى المقارنة عادلة.
-- =====================================================================

create table public.prepost_quizzes (
  item_id     uuid primary key references public.committee_plan_items (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  section     public.section not null,
  committee   public.committee not null,
  title       text not null,
  questions   jsonb not null default '[]'::jsonb check (jsonb_typeof(questions) = 'array'),  -- [{q, choices[], correct}]
  pre_token   text not null unique,
  post_token  text not null unique,
  phase       text not null default 'pre' check (phase in ('pre', 'post', 'closed')),
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index prepost_quizzes_project_idx on public.prepost_quizzes (project_id);
create trigger prepost_quizzes_section before insert or update on public.prepost_quizzes
  for each row execute function private.team_member_section();
create trigger prepost_quizzes_touch before update on public.prepost_quizzes
  for each row execute function private.touch_updated_at();
create trigger prepost_quizzes_lock before insert or update or delete on public.prepost_quizzes
  for each row execute function private.project_lock_guard();

create table public.prepost_answers (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references public.prepost_quizzes (item_id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  phase       text not null check (phase in ('pre', 'post')),
  picks       smallint[] not null,   -- رقم الخيار المختار لكل سؤال (من 0)
  correct     int not null,
  total       int not null check (total > 0),
  created_at  timestamptz not null default now()
);
create index prepost_answers_item_idx on public.prepost_answers (item_id, phase);
create trigger prepost_answers_lock before insert or update or delete on public.prepost_answers
  for each row execute function private.project_lock_guard();

-- الأسئلة من عنصر الخطة: يرفض الناقص برسالة تقول أي سؤال
create function private.quiz_questions(p_data jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  r jsonb; i int := 0; q text; ch text[]; k text; letter text; idx int; out jsonb := '[]'::jsonb;
begin
  for r in select e from jsonb_array_elements(case when jsonb_typeof(p_data -> 'questions') = 'array' then p_data -> 'questions' else '[]'::jsonb end) e loop
    i := i + 1;
    if jsonb_typeof(r) = 'string' then
      q := btrim(r #>> '{}');
      r := '{}'::jsonb;
    else
      q := btrim(coalesce(r ->> 'q', ''));
    end if;
    continue when q = '' and coalesce(r ->> 'a', '') = '' and coalesce(r ->> 'b', '') = '';
    ch := '{}';
    foreach k in array array['a', 'b', 'c', 'd'] loop
      exit when btrim(coalesce(r ->> k, '')) = '';
      ch := ch || left(btrim(r ->> k), 200);
    end loop;
    letter := r ->> 'correct';
    idx := array_position(array['أ', 'ب', 'ج', 'د'], letter) - 1;
    if q = '' or cardinality(ch) < 2 or idx is null or idx >= cardinality(ch) then
      raise exception 'السؤال % ناقص: يحتاج نصاً، وخيارين على الأقل بالترتيب، والإجابة الصحيحة من الخيارات المكتوبة', i
        using errcode = 'check_violation';
    end if;
    out := out || jsonb_build_array(jsonb_build_object('q', left(q, 300), 'choices', to_jsonb(ch), 'correct', idx));
  end loop;
  return out;
end $$;

-- فتح الرابط (القبلية أو البعدية) أو إغلاقه: لمن يكتب خطة اللجنة
create function public.open_quiz(p_item uuid, p_phase text) returns void
language plpgsql security definer set search_path = '' as $$
declare it public.committee_plan_items; qz public.prepost_quizzes; v_q jsonb;
begin
  if p_phase not in ('pre', 'post', 'closed') then
    raise exception 'حالة غير معروفة' using errcode = 'check_violation';
  end if;
  select * into it from public.committee_plan_items where id = p_item;
  if not found or not private.can_write_plan(it.project_id, it.committee) then
    raise exception 'لا تملك هذا' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(it.data ->> 'prepost', '') <> 'يوجد' then
    raise exception 'فعّل «الأسئلة القبلية والبعدية» في الجلسة أولاً' using errcode = 'check_violation';
  end if;
  select * into qz from public.prepost_quizzes where item_id = p_item for update;
  if p_phase <> 'closed' and (not found or not exists (select 1 from public.prepost_answers a where a.item_id = p_item)) then
    v_q := private.quiz_questions(it.data);
    if jsonb_array_length(v_q) = 0 then
      raise exception 'اكتب أسئلة الجلسة وخياراتها أولاً' using errcode = 'check_violation';
    end if;
  end if;
  if qz.item_id is null then
    if p_phase = 'closed' then return; end if;
    insert into public.prepost_quizzes (item_id, project_id, committee, title, questions, pre_token, post_token, phase, created_by)
    values (p_item, it.project_id, it.committee, it.title, v_q,
            replace(gen_random_uuid()::text, '-', ''), replace(gen_random_uuid()::text, '-', ''), p_phase, private.effective_uid());
  else
    update public.prepost_quizzes
       set phase = p_phase,
           questions = coalesce(v_q, questions),
           title = case when v_q is not null then it.title else title end
     where item_id = p_item;
  end if;
  perform private.write_audit('quiz.' || p_phase, 'prepost_quizzes', p_item::text,
    jsonb_build_object('title', it.title), null, it.section);
end $$;
revoke execute on function public.open_quiz(uuid, text) from public, anon;
grant execute on function public.open_quiz(uuid, text) to authenticated;

-- النتائج: لكل من يرى المشروع
create function private.quiz_phase_stats(p_item uuid, p_phase text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('n', count(*),
           'pct', case when count(*) > 0 then round(100.0 * sum(correct) / nullif(sum(total), 0)) end)
    from public.prepost_answers where item_id = p_item and phase = p_phase
$$;

create function private.quiz_question_pct(p_item uuid, p_phase text, p_i int, p_correct int) returns int
language sql stable security definer set search_path = '' as $$
  select case when count(*) > 0 then round(100.0 * count(*) filter (where picks[p_i] = p_correct) / count(*))::int end
    from public.prepost_answers where item_id = p_item and phase = p_phase
$$;
create function public.project_quizzes(p_project uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'item_id', z.item_id, 'committee', z.committee, 'title', z.title, 'phase', z.phase,
           'pre_token', case when private.can_write_plan(z.project_id, z.committee) then z.pre_token end,
           'post_token', case when private.can_write_plan(z.project_id, z.committee) then z.post_token end,
           'locked', exists (select 1 from public.prepost_answers a where a.item_id = z.item_id),
           'pre', private.quiz_phase_stats(z.item_id, 'pre'),
           'post', private.quiz_phase_stats(z.item_id, 'post'),
           'questions', (select coalesce(jsonb_agg(jsonb_build_object(
                             'q', q.v ->> 'q', 'choices', q.v -> 'choices', 'correct', (q.v ->> 'correct')::int,
                             'pre', private.quiz_question_pct(z.item_id, 'pre', q.i::int, (q.v ->> 'correct')::int),
                             'post', private.quiz_question_pct(z.item_id, 'post', q.i::int, (q.v ->> 'correct')::int)) order by q.i), '[]'::jsonb)
                           from jsonb_array_elements(z.questions) with ordinality q(v, i))
         ) order by z.created_at), '[]'::jsonb)
    from public.prepost_quizzes z
   where z.project_id = p_project and private.can_view_project(p_project)
$$;

revoke execute on function private.quiz_phase_stats(uuid, text) from public, anon, authenticated;
revoke execute on function private.quiz_question_pct(uuid, text, int, int) from public, anon, authenticated;
revoke execute on function public.project_quizzes(uuid) from public, anon;
grant execute on function public.project_quizzes(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- للعموم (بدون دخول): الأسئلة بالرابط، بلا الإجابات الصحيحة
-- ---------------------------------------------------------------------
create function public.quiz_form(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'project', p.name, 'title', z.title,
           'phase', case when z.pre_token = p_token then 'pre' else 'post' end,
           'open', z.phase = case when z.pre_token = p_token then 'pre' else 'post' end,
           'questions', (select coalesce(jsonb_agg(jsonb_build_object('q', q ->> 'q', 'choices', q -> 'choices')), '[]'::jsonb)
                           from jsonb_array_elements(z.questions) q))
    from public.prepost_quizzes z join public.projects p on p.id = z.project_id
   where (z.pre_token = p_token or z.post_token = p_token) and p.status = 'active'
$$;
revoke execute on function public.quiz_form(text) from public;
grant execute on function public.quiz_form(text) to anon, authenticated;

create function public.submit_quiz(p_token text, p_picks int[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare z public.prepost_quizzes; v_phase text; n int; c int := 0; i int;
begin
  select * into z from public.prepost_quizzes where pre_token = p_token or post_token = p_token;
  if not found then
    raise exception 'الأسئلة مغلقة' using errcode = 'check_violation';
  end if;
  v_phase := case when z.pre_token = p_token then 'pre' else 'post' end;
  if z.phase <> v_phase or not exists (select 1 from public.projects where id = z.project_id and status = 'active') then
    raise exception 'الأسئلة مغلقة' using errcode = 'check_violation';
  end if;
  n := jsonb_array_length(z.questions);
  if coalesce(cardinality(p_picks), 0) <> n then
    raise exception 'أجب عن كل الأسئلة' using errcode = 'check_violation';
  end if;
  for i in 1 .. n loop
    if p_picks[i] is null or p_picks[i] < 0 or p_picks[i] >= jsonb_array_length(z.questions -> (i - 1) -> 'choices') then
      raise exception 'أجب عن كل الأسئلة' using errcode = 'check_violation';
    end if;
    if p_picks[i] = (z.questions -> (i - 1) ->> 'correct')::int then c := c + 1; end if;
  end loop;
  if (select count(*) from public.prepost_answers where item_id = z.item_id and phase = v_phase) >= 3000 then
    raise exception 'الأسئلة مغلقة' using errcode = 'check_violation';
  end if;
  insert into public.prepost_answers (item_id, project_id, phase, picks, correct, total)
  values (z.item_id, z.project_id, v_phase, p_picks::smallint[], c, n);
  -- النتيجة للمشارك بعد البعدية فقط (القبلية لا تكشف الإجابات)
  return case when v_phase = 'post' then jsonb_build_object('correct', c, 'total', n) else '{}'::jsonb end;
end $$;
revoke execute on function public.submit_quiz(text, int[]) from public;
grant execute on function public.submit_quiz(text, int[]) to anon, authenticated;

-- ---------------------------------------------------------------------
-- القراءة المباشرة: لا شيء (النتائج عبر project_quizzes)
-- ---------------------------------------------------------------------
alter table public.prepost_quizzes enable row level security;
alter table public.prepost_answers enable row level security;
revoke all on public.prepost_quizzes, public.prepost_answers from public, anon, authenticated;
