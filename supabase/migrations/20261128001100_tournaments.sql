-- =====================================================================
-- منظومة عنان — المرحلة 4 (ب ٤): البطولات
-- البطولة عنصر في خطة اللجنة الرياضية (جزء tournaments) وفرقها في data.team_names.
-- جدول المباريات يُولَّد: دوري (كل فريق يلعب مع الكل)، أو خروج المغلوب،
-- أو مجموعات ثم خروج المغلوب لأول وثاني كل مجموعة. النتائج تُسجَّل أثناء التنفيذ،
-- وفائز مباراة خروج المغلوب يصعد للدور التالي تلقائياً.
-- ومعها: مبلغ بند «الجوائز» في سياق الخطة لملخص تكلفة الجوائز.
-- =====================================================================

create table public.tournament_matches (
  id           uuid primary key default gen_random_uuid(),
  item_id      uuid not null references public.committee_plan_items (id) on delete cascade,
  project_id   uuid not null references public.projects (id) on delete cascade,
  section      public.section not null,
  stage        text not null check (stage in ('league', 'group', 'ko')),
  grp          int check (grp between 1 and 8),
  round        int not null check (round between 1 and 64),
  slot         int not null check (slot between 1 and 64),
  home         text check (home is null or length(home) <= 100),
  away         text check (away is null or length(away) <= 100),
  home_score   int check (home_score between 0 and 999),
  away_score   int check (away_score between 0 and 999),
  meeting_id   uuid references public.meetings (id) on delete set null,
  recorded_by  uuid references public.profiles (id),
  recorded_at  timestamptz,
  unique (item_id, stage, round, slot)
);
create index tournament_matches_item_idx on public.tournament_matches (item_id, stage, round, slot);
create trigger tournament_matches_section before insert or update on public.tournament_matches
  for each row execute function private.team_member_section();

create function private.tournament_item(p_item uuid) returns public.committee_plan_items
language plpgsql security definer set search_path = '' as $$
declare it public.committee_plan_items;
begin
  select * into it from public.committee_plan_items where id = p_item;
  if not found or it.committee <> 'sports' or it.part <> 'tournaments' then
    raise exception 'البطولة غير موجودة' using errcode = 'check_violation';
  end if;
  if not private.can_write_plan(it.project_id, 'sports') then
    raise exception 'إدارة البطولات للجنة الرياضية' using errcode = 'insufficient_privilege';
  end if;
  return it;
end $$;

-- وضع الفائز في مكانه من الدور التالي
create function private.ko_advance(p_item uuid, p_round int, p_slot int, p_team text) returns void
language sql security definer set search_path = '' as $$
  update public.tournament_matches
     set home = case when p_slot % 2 = 1 then p_team else home end,
         away = case when p_slot % 2 = 0 then p_team else away end
   where item_id = p_item and stage = 'ko' and round = p_round + 1 and slot = (p_slot + 1) / 2
$$;

-- توليد الجدول. p_mode: league | group | ko. p_teams: الفرق بترتيبها (افتراضياً كل الفرق).
-- في خروج المغلوب الترتيب هو التصنيف: الأول يقابل الأخير.
create function public.generate_fixtures(p_item uuid, p_mode text, p_teams text[] default null) returns int
language plpgsql security definer set search_path = '' as $$
declare it public.committee_plan_items; v_all text[]; v_t text[]; n int; r int; i int; v_size int; v_rounds int;
        v_home text; v_away text; v_slot int; v_n int := 0; v_arr text[]; v_seed int[]; v_size2 int; v_g int; k int; v_grp text[];
begin
  it := private.tournament_item(p_item);
  select coalesce(array_agg(btrim(x)), '{}') into v_all
    from jsonb_array_elements_text(case when jsonb_typeof(it.data->'team_names') = 'array' then it.data->'team_names' else '[]'::jsonb end) x
   where btrim(x) <> '';
  if p_mode not in ('league', 'group', 'ko') then
    raise exception 'نظام غير معروف' using errcode = 'check_violation';
  end if;
  v_t := coalesce(p_teams, v_all);
  if exists (select 1 from unnest(v_t) x where not (x = any (v_all))) then
    raise exception 'فريق ليس من فرق البطولة' using errcode = 'check_violation';
  end if;
  n := coalesce(array_length(v_t, 1), 0);
  if n < 2 or n > 32 then
    raise exception 'البطولة تحتاج من فريقين إلى 32 فريقاً' using errcode = 'check_violation';
  end if;
  if (select count(distinct x) from unnest(v_t) x) <> n then
    raise exception 'أسماء الفرق مكررة' using errcode = 'check_violation';
  end if;
  if p_mode = 'group' and n < 4 then
    raise exception 'المجموعات تحتاج أربعة فرق على الأقل' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.tournament_matches where item_id = p_item and stage = p_mode and home_score is not null) then
    raise exception 'توجد نتائج مسجلة في هذا الدور. لا يُعاد توليده' using errcode = 'check_violation';
  end if;
  delete from public.tournament_matches where item_id = p_item and stage = p_mode;

  if p_mode in ('league', 'group') then
    -- المجموعات: مجموعتان، أو مجموعة لكل أربعة فرق من ثمانية فأكثر. التوزيع بالتناوب.
    v_g := case when p_mode = 'league' then 1 when n >= 8 then ceil(n / 4.0)::int else 2 end;
    v_slot := 0;
    for k in 1 .. v_g loop
      select array_agg(v_t[o] order by o) into v_grp from generate_series(k, n, v_g) o;
      -- طريقة الدائرة: فريق ثابت والباقون يدورون. العدد الفردي يأخذ «راحة».
      v_arr := v_grp;
      if array_length(v_arr, 1) % 2 = 1 then v_arr := v_arr || array[null::text]; end if;
      v_size := array_length(v_arr, 1);
      for r in 1 .. v_size - 1 loop
        for i in 1 .. v_size / 2 loop
          v_home := v_arr[i]; v_away := v_arr[v_size + 1 - i];
          if v_home is not null and v_away is not null then
            v_slot := v_slot + 1;
            insert into public.tournament_matches (item_id, project_id, stage, grp, round, slot, home, away)
            values (p_item, it.project_id, p_mode, case when p_mode = 'group' then k end, r, v_slot,
                    case when r % 2 = 0 then v_away else v_home end, case when r % 2 = 0 then v_home else v_away end);
            v_n := v_n + 1;
          end if;
        end loop;
        v_arr := array[v_arr[1], v_arr[v_size]] || v_arr[2:v_size - 1];
      end loop;
    end loop;
  else
    -- خروج المغلوب: أقرب قوة لـ2، وترتيب القرعة المعتاد (الأول والثاني لا يلتقيان قبل النهائي).
    -- من لا خصم له يصعد مباشرة.
    v_size := 2;
    while v_size < n loop v_size := v_size * 2; end loop;
    v_rounds := (ln(v_size) / ln(2))::int;
    v_seed := array[1, 2];
    while array_length(v_seed, 1) < v_size loop
      v_size2 := array_length(v_seed, 1) * 2;
      select array_agg(x order by o) into v_seed
        from (select s.v as x, s.o * 2 - 1 as o from unnest(v_seed) with ordinality s(v, o)
              union all
              select v_size2 + 1 - s.v, s.o * 2 from unnest(v_seed) with ordinality s(v, o)) q;
    end loop;
    for i in 1 .. v_size / 2 loop
      v_home := v_t[v_seed[2 * i - 1]];
      v_away := case when v_seed[2 * i] <= n then v_t[v_seed[2 * i]] end;
      insert into public.tournament_matches (item_id, project_id, stage, round, slot, home, away)
      values (p_item, it.project_id, 'ko', 1, i, v_home, v_away);
      v_n := v_n + 1;
    end loop;
    for r in 2 .. v_rounds loop
      for i in 1 .. (v_size / (2 ^ r))::int loop
        insert into public.tournament_matches (item_id, project_id, stage, round, slot)
        values (p_item, it.project_id, 'ko', r, i);
        v_n := v_n + 1;
      end loop;
    end loop;
    for i in 1 .. v_size / 2 loop
      if v_seed[2 * i] > n then
        perform private.ko_advance(p_item, 1, i, v_t[v_seed[2 * i - 1]]);
      end if;
    end loop;
  end if;
  return v_n;
end $$;

create function public.record_match(p_match uuid, p_home int, p_away int, p_meeting uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.tournament_matches; it public.committee_plan_items;
begin
  select * into m from public.tournament_matches where id = p_match;
  if not found then raise exception 'المباراة غير موجودة' using errcode = 'check_violation'; end if;
  it := private.tournament_item(m.item_id);
  if m.home is null or m.away is null then
    raise exception 'طرفا المباراة لم يتحددا بعد' using errcode = 'check_violation';
  end if;
  if p_home is null or p_away is null or p_home < 0 or p_away < 0 or p_home > 999 or p_away > 999 then
    raise exception 'اكتب النتيجة' using errcode = 'check_violation';
  end if;
  if m.stage = 'ko' and exists (select 1 from public.tournament_matches n
       where n.item_id = m.item_id and n.stage = 'ko' and n.round = m.round + 1 and n.slot = (m.slot + 1) / 2 and n.home_score is not null) then
    raise exception 'سُجّلت نتيجة الدور التالي. لا تُعدّل هذه المباراة' using errcode = 'check_violation';
  end if;
  if m.stage = 'ko' and p_home = p_away then
    raise exception 'مباراة خروج المغلوب تحتاج فائزاً (بعد الترجيح إن لزم)' using errcode = 'check_violation';
  end if;
  if p_meeting is not null and not exists (select 1 from public.meetings where id = p_meeting and project_id = it.project_id) then
    raise exception 'اللقاء ليس من هذا المشروع' using errcode = 'check_violation';
  end if;
  update public.tournament_matches
     set home_score = p_home, away_score = p_away, meeting_id = coalesce(p_meeting, meeting_id),
         recorded_by = private.effective_uid(), recorded_at = now()
   where id = p_match;
  if m.stage = 'ko' then
    perform private.ko_advance(m.item_id, m.round, m.slot, case when p_home > p_away then m.home else m.away end);
  end if;
end $$;

-- تبديل فريقين في الدور الأول قبل أي نتيجة
create function public.swap_ko_teams(p_item uuid, p_a text, p_b text) returns void
language plpgsql security definer set search_path = '' as $$
declare it public.committee_plan_items; m record;
begin
  it := private.tournament_item(p_item);
  if exists (select 1 from public.tournament_matches where item_id = p_item and stage = 'ko' and home_score is not null) then
    raise exception 'بدأت المباريات. لا تُبدّل المواجهات' using errcode = 'check_violation';
  end if;
  if p_a = p_b or not exists (select 1 from public.tournament_matches where item_id = p_item and stage = 'ko' and round = 1 and p_a in (home, away))
     or not exists (select 1 from public.tournament_matches where item_id = p_item and stage = 'ko' and round = 1 and p_b in (home, away)) then
    raise exception 'اختر فريقين من الدور الأول' using errcode = 'check_violation';
  end if;
  update public.tournament_matches
     set home = case when home = p_a then p_b when home = p_b then p_a else home end,
         away = case when away = p_a then p_b when away = p_b then p_a else away end
   where item_id = p_item and stage = 'ko' and round = 1;
  -- إعادة بناء ما بعد الدور الأول: من لا خصم له يصعد
  update public.tournament_matches set home = null, away = null where item_id = p_item and stage = 'ko' and round > 1;
  for m in select slot, home from public.tournament_matches where item_id = p_item and stage = 'ko' and round = 1 and away is null and home is not null loop
    perform private.ko_advance(p_item, 1, m.slot, m.home);
  end loop;
  -- فريق في خانة الضيف بلا مضيف: يُنقل للمضيف ويصعد
  for m in select slot, away from public.tournament_matches where item_id = p_item and stage = 'ko' and round = 1 and home is null and away is not null loop
    update public.tournament_matches set home = m.away, away = null where item_id = p_item and stage = 'ko' and round = 1 and slot = m.slot;
    perform private.ko_advance(p_item, 1, m.slot, m.away);
  end loop;
end $$;

-- سياق الخطة: ومعه مبلغ بند «الجوائز» من الميزانية المعتمدة
create or replace function public.plan_context(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pr public.projects; v_goals text; v_team int; v_budget jsonb;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_view_project(p_project) then
    raise exception 'لا تملك صلاحية على هذا المشروع' using errcode = 'insufficient_privilege';
  end if;
  select p.goals, p.budget into v_goals, v_budget from public.proposals p where p.id = pr.proposal_id;
  select count(distinct tm.user_id) into v_team from public.team_members tm where tm.project_id = p_project;
  return jsonb_build_object('goals', coalesce(v_goals, ''), 'team', coalesce(v_team, 0) + 1,
                            'participants', coalesce(pr.target_count, 0),
                            'prizes_budget', (select coalesce(sum((l->>'amount')::numeric), 0)
                                                from jsonb_array_elements(coalesce(v_budget, '[]'::jsonb)) l
                                               where l->>'name' = 'الجوائز' and jsonb_typeof(l->'amount') = 'number'));
end $$;

alter table public.tournament_matches enable row level security;
create policy tournament_matches_read on public.tournament_matches for select to authenticated
  using (private.can_view_project(project_id));
revoke all on public.tournament_matches from anon;
grant select on public.tournament_matches to authenticated;

revoke execute on all functions in schema private from public, anon;
revoke execute on function private.tournament_item(uuid) from authenticated;
revoke execute on function private.ko_advance(uuid, int, int, text) from authenticated;
revoke execute on function public.generate_fixtures(uuid, text, text[]) from public, anon;
revoke execute on function public.record_match(uuid, int, int, uuid) from public, anon;
revoke execute on function public.swap_ko_teams(uuid, text, text) from public, anon;
grant execute on function public.swap_ko_teams(uuid, text, text) to authenticated;
grant execute on function public.generate_fixtures(uuid, text, text[]) to authenticated;
grant execute on function public.record_match(uuid, int, int, uuid) to authenticated;
