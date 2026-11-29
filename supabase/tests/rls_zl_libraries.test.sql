-- اختبارات المكتبات المشتركة وفحص المواقع ومهام الإعلام.
-- المشروع 10000000-…01: قائده 04. التغذية: 05 مسؤول و06 عضو. الإعلامية: 40 مسؤول.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

set role authenticated;

-- دليل المطاعم
select test.login('00000000-0000-0000-0000-000000000006');
create temp table t_lib as select public.save_library_entry('10000000-0000-0000-0000-000000000001', 'restaurant', null, 'مطعم الوادي', '{"city":"الرياض"}') id;
select test.ok((select count(*) from public.library_entries where title = 'مطعم الوادي') = 1, 'عضو التغذية يضيف مطعماً للدليل المشترك');
select public.rate_library_entry('10000000-0000-0000-0000-000000000001', (select id from t_lib), 'أ', 'ممتاز');
select public.rate_library_entry('10000000-0000-0000-0000-000000000001', (select id from t_lib), 'ب', null);
select test.ok((select count(*) = 1 and min(rating) = 'ب' from public.library_ratings), 'تقييم واحد لكل مشروع ويُحدَّث');
select test.throws($$select public.save_library_entry('10000000-0000-0000-0000-000000000001', 'activity', null, 'لعبة', '{}')$$,
                   'عضو التغذية لا يضيف لمكتبة الأنشطة');
select test.throws($$select public.save_library_entry('10000000-0000-0000-0000-000000000001', 'nothing', null, 'س', '{}')$$, 'مكتبة غير معروفة');
select test.throws($$insert into public.library_entries (kind, title) values ('restaurant', 'مباشر')$$, 'المكتبة لا تُكتب مباشرة');

select test.login('00000000-0000-0000-0000-000000000040');
select test.ok((select count(*) from public.library_entries) = 1, 'كل الداخليين يرون الدليل المشترك');
select test.throws($$select public.save_library_entry('10000000-0000-0000-0000-000000000001', 'restaurant', (select id from t_lib), 'تغيير', '{}')$$,
                   'لا يعدّل العنصر إلا من أضافه أو مدير المشاريع');
select test.throws($$select public.rate_library_entry('10000000-0000-0000-0000-000000000001', (select id from t_lib), 'د', null)$$,
                   'غير عضو اللجنة لا يقيّم');

select test.login('00000000-0000-0000-0000-000000000009');
select test.ok(not exists (select 1 from public.library_entries), 'ماي اي لا ترى المكتبات');

select test.login('00000000-0000-0000-0000-000000000002');
select public.archive_library_entry((select id from t_lib));
select test.ok((select not active from public.library_entries where id = (select id from t_lib)), 'مدير المشاريع يخفي عنصراً من المكتبة');

-- قوالب الفحص: مدير المشاريع يضيف
select public.add_site_check_template(null, 'مدرسة', 'الإسعافات الأولية متوفرة');
select test.ok(exists (select 1 from public.template_items where kind = 'site_check' and title = 'الإسعافات الأولية متوفرة'), 'مدير المشاريع يضيف بنداً لقالب الفحص');
select test.throws($$select public.add_site_check_template(null, 'مدرسة', 'الإسعافات الأولية متوفرة')$$, 'لا يتكرر بند في قالب النوع');
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.add_site_check_template('10000000-0000-0000-0000-000000000001', 'مدرسة', 'بند')$$,
                   'غير مسؤول اللوجستية لا يعدّل القالب');
select test.throws($$select public.save_site_checks((select id from public.committee_plan_items limit 1), '[]')$$, 'الفحص لمواقع اللوجستية فقط');

-- مهام الإعلام بعد اعتماد المتطلبات
select test.login('00000000-0000-0000-0000-000000000040');
select public.save_plan_item('10000000-0000-0000-0000-000000000001', 'media', 'coverage', null, 'صور اللقاء', null, '{"kind":"صور","every":"لقاء","recs":["افتتاحية اللقاء"]}');
select test.throws($$select public.generate_media_tasks('10000000-0000-0000-0000-000000000001')$$, 'لا تُحوَّل المتطلبات قبل اعتمادها');
select public.submit_plan_parts('10000000-0000-0000-0000-000000000001', 'media', '{coverage}');
select test.login('00000000-0000-0000-0000-000000000004');
select public.decide_plan_part('10000000-0000-0000-0000-000000000001', 'media', 'coverage', 'approve', null);
select test.login('00000000-0000-0000-0000-000000000040');
select public.generate_media_tasks('10000000-0000-0000-0000-000000000001');
select test.ok((select count(*) from public.tasks where committee = 'media' and title like 'صور اللقاء · اللقاء %')
               = (select count(*) from public.meetings where project_id = '10000000-0000-0000-0000-000000000001')
           and exists (select 1 from public.tasks where committee = 'media'),
               'كل متطلب يصير مهمة لكل لقاء لمسؤول الإعلامية');
select public.generate_media_tasks('10000000-0000-0000-0000-000000000001');
select test.ok((select count(*) from public.tasks where committee = 'media' and title like 'صور اللقاء · اللقاء %')
               = (select count(*) from public.meetings where project_id = '10000000-0000-0000-0000-000000000001'),
               'التحويل مرة ثانية لا يكرر المهام');
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.generate_media_tasks('10000000-0000-0000-0000-000000000001')$$, 'غير مسؤول الإعلامية لا يحوّل متطلباتها');

reset role;
\o
