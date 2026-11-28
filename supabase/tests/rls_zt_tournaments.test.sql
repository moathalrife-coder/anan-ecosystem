-- اختبارات البطولات: توليد الجدول، وتسجيل النتائج، وصعود الفائز.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

set role authenticated;

select test.login('00000000-0000-0000-0000-000000000004');
create temp table t_t as select public.save_plan_item('10000000-0000-0000-0000-000000000001', 'sports', 'tournaments', null, 'دوري القدم', null,
  '{"team_names":["الصقور","النمور","الأسود","الذئاب","النسور"]}') id;
select test.ok(public.generate_fixtures((select id from t_t), 'league') = 10, 'الدوري بخمسة فرق: عشر مباريات');
select test.ok((select count(distinct round) from public.tournament_matches where item_id = (select id from t_t) and stage = 'league') = 5,
               'الدوري الفردي: خمس جولات مع راحة');
select test.ok(not exists (
  select 1 from (select x, count(*) c from public.tournament_matches, lateral (values (home), (away)) v(x)
                  where item_id = (select id from t_t) and stage = 'league' group by x) q where c <> 4), 'كل فريق يلعب مع الجميع مرة واحدة');
select test.throws($$select public.generate_fixtures((select id from t_t), 'ko', array['الصقور','فريق غريب'])$$, 'لا يدخل فريق من خارج البطولة');
select test.throws($$select public.generate_fixtures((select id from t_t), 'ko', array['الصقور'])$$, 'خروج المغلوب يحتاج فريقين على الأقل');

-- خروج المغلوب بخمسة فرق: ثمانية مقاعد، وثلاثة يصعدون مباشرة
select test.ok(public.generate_fixtures((select id from t_t), 'ko') = 7, 'خروج المغلوب بخمسة فرق: سبع مباريات في ثلاثة أدوار');
select test.ok((select count(*) from public.tournament_matches where item_id = (select id from t_t) and stage = 'ko' and round = 1 and away is null) = 3,
               'ثلاثة فرق بلا خصم في الدور الأول');
select test.ok((select count(*) from public.tournament_matches where item_id = (select id from t_t) and stage = 'ko' and round = 2
                 and home is not null and away is null) = 1
           and (select count(*) from public.tournament_matches where item_id = (select id from t_t) and stage = 'ko' and round = 2
                 and home is not null and away is not null) = 1, 'من لا خصم له يصعد للدور الثاني');
select test.ok((select home = 'الصقور' from public.tournament_matches where item_id = (select id from t_t) and stage = 'ko' and round = 1 and slot = 1)
           and (select home = 'النمور' from public.tournament_matches where item_id = (select id from t_t) and stage = 'ko' and round = 1 and slot = 3),
               'الأول والثاني في نصفين مختلفين');

-- تسجيل النتائج
select test.throws($$select public.record_match((select id from public.tournament_matches where item_id = (select id from t_t) and stage = 'ko' and round = 3), 1, 0)$$,
                   'لا تُسجل مباراة لم يتحدد طرفاها');
select test.throws($$select public.record_match((select id from public.tournament_matches where item_id = (select id from t_t) and stage = 'ko' and round = 1 and away is not null), 2, 2)$$,
                   'لا تعادل في خروج المغلوب');
select public.record_match((select id from public.tournament_matches where item_id = (select id from t_t) and stage = 'ko' and round = 1 and away is not null), 1, 3);
select test.ok(exists (select 1 from public.tournament_matches where item_id = (select id from t_t) and stage = 'ko' and round = 2 and 'النسور' in (home, away)),
               'الفائز يصعد للدور التالي');
select test.throws($$select public.generate_fixtures((select id from t_t), 'ko')$$, 'لا يُعاد توليد دور فيه نتائج');
select public.record_match((select id from public.tournament_matches where item_id = (select id from t_t) and stage = 'league' and round = 1 and slot = 1), 2, 2);
select test.ok((select home_score = 2 and recorded_by is not null from public.tournament_matches where item_id = (select id from t_t) and stage = 'league' and round = 1 and slot = 1),
               'التعادل مقبول في الدوري ويُسجل من سجّله');

-- صعود ثم منع تعديل ما قبله
select public.record_match((select id from public.tournament_matches where item_id = (select id from t_t) and stage = 'ko' and round = 2 and 'النسور' in (home, away)), 0, 1);
select test.throws($$select public.record_match((select id from public.tournament_matches where item_id = (select id from t_t) and stage = 'ko' and round = 1 and away is not null), 3, 1)$$,
                   'لا تُعدل مباراة بعد تسجيل نتيجة الدور التالي');

-- المجموعات وتبديل المواجهات
create temp table t_g as select public.save_plan_item('10000000-0000-0000-0000-000000000001', 'sports', 'tournaments', null, 'بطولة الطائرة', null,
  '{"team_names":["أ1","أ2","أ3","أ4","أ5","أ6"]}') id;
select test.ok(public.generate_fixtures((select id from t_g), 'group') = 6, 'ستة فرق في مجموعتين: ست مباريات');
select test.ok((select count(distinct grp) from public.tournament_matches where item_id = (select id from t_g) and stage = 'group') = 2, 'مباريات كل مجموعة معلّمة بها');
select test.ok(not exists (select 1 from public.tournament_matches a join public.tournament_matches b on a.item_id = b.item_id and a.stage = b.stage
                 and a.grp <> b.grp and (a.home in (b.home, b.away) or a.away in (b.home, b.away)) where a.item_id = (select id from t_g)), 'لا يلعب فريق في مجموعتين');
select public.generate_fixtures((select id from t_g), 'ko', array['أ1','أ2','أ3','أ4']);
select test.ok((select home = 'أ1' and away = 'أ4' from public.tournament_matches where item_id = (select id from t_g) and stage = 'ko' and round = 1 and slot = 1),
               'خروج المغلوب: الأول يقابل الرابع');
select public.swap_ko_teams((select id from t_g), 'أ4', 'أ3');
select test.ok((select away = 'أ3' from public.tournament_matches where item_id = (select id from t_g) and stage = 'ko' and round = 1 and slot = 1), 'تبديل فريقين في الدور الأول');
select test.throws($$select public.swap_ko_teams((select id from t_g), 'أ1', 'أ6')$$, 'لا يُبدّل فريق ليس في الدور الأول');
select public.record_match((select id from public.tournament_matches where item_id = (select id from t_g) and stage = 'ko' and round = 1 and slot = 1), 2, 0);
select test.throws($$select public.swap_ko_teams((select id from t_g), 'أ1', 'أ2')$$, 'لا تبديل بعد بدء المباريات');
select test.ok(public.plan_context('10000000-0000-0000-0000-000000000001') ? 'prizes_budget', 'سياق الخطة فيه مبلغ بند الجوائز');

-- الصلاحيات
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.generate_fixtures((select id from t_t), 'league')$$, 'عضو لجنة أخرى لا يدير البطولة');
select test.ok((select count(*) from public.tournament_matches where item_id = (select id from t_t)) = 17, 'أعضاء المشروع يرون جدول المباريات');
select test.login('00000000-0000-0000-0000-000000000009');
select test.ok((select count(*) from public.tournament_matches) = 0, 'من خارج المشروع لا يرى المباريات');
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.generate_fixtures((select id from public.committee_plan_items where committee = 'food' limit 1), 'league')$$, 'التوليد لعناصر البطولات فقط');

reset role;
\o
