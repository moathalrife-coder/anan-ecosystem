-- اختبارات المرحلة 4 (ب): خطط اللجان.
-- المشروع 10000000-…01: قائده 04. لجنة التغذية: 05 مسؤول، و06 عضو. الإعلامية: 40 مسؤول.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

set role authenticated;

-- عضو اللجنة يكتب، وغير العضو لا
select test.login('00000000-0000-0000-0000-000000000040');
select test.throws($$select public.save_plan_item('10000000-0000-0000-0000-000000000001', 'food', 'meals', null, 'عشاء اللقاء 1', null, '{}')$$,
                   'عضو لجنة أخرى لا يكتب خطة التغذية');
select test.throws($$insert into public.committee_plan_items (project_id, committee, part, title) values ('10000000-0000-0000-0000-000000000001', 'food', 'meals', 'مباشر')$$,
                   'عناصر الخطة لا تُكتب مباشرة');

select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.save_plan_item('10000000-0000-0000-0000-000000000001', 'food', 'courses', null, 'جزء غريب', null, '{}')$$,
                   'لا جزء خارج أجزاء خطة اللجنة');
select test.throws($$select public.save_plan_item('10000000-0000-0000-0000-000000000001', 'food', 'meals', null, 'ع', null, '{}')$$, 'العنوان مطلوب');
select public.save_plan_item('10000000-0000-0000-0000-000000000001', 'food', 'meals', null, 'عشاء اللقاء 1',
  (select id from public.meetings where project_id = '10000000-0000-0000-0000-000000000001' limit 1), '{"count":"70","restaurants":"مطعم الوادي"}');
select test.ok((select count(*) from public.committee_plan_items where committee = 'food' and part = 'meals') = 1, 'عضو اللجنة يكتب عنصراً في خطتها');
select test.throws($$select public.submit_plan_parts('10000000-0000-0000-0000-000000000001', 'food', '{meals}')$$, 'العضو غير المسؤول لا يرفع الخطة');

-- المسؤول يرفع
select test.login('00000000-0000-0000-0000-000000000005');
select test.throws($$select public.submit_plan_parts('10000000-0000-0000-0000-000000000001', 'food', '{hospitality}')$$, 'لا يُرفع جزء فارغ');
select public.submit_plan_parts('10000000-0000-0000-0000-000000000001', 'food', '{meals}', 'جاهزة');
select test.ok((select status = 'submitted' from public.committee_plan_parts where committee = 'food' and part = 'meals'), 'المسؤول يرفع الجزء المكتمل');
select test.throws($$select public.save_plan_item('10000000-0000-0000-0000-000000000001', 'food', 'meals', null, 'غداء', null, '{}')$$,
                   'الجزء المرفوع مقفل حتى يُقرَّر فيه');
select public.save_plan_item('10000000-0000-0000-0000-000000000001', 'food', 'hospitality', null, 'ماء', null, '{"qty":"40"}');
select test.ok((select status = 'draft' from public.committee_plan_parts where committee = 'food' and part = 'hospitality'), 'غير المكتمل يبقى عند صاحبه');
select test.throws($$select public.decide_plan_part('10000000-0000-0000-0000-000000000001', 'food', 'meals', 'approve', null)$$, 'المسؤول لا يعتمد خطته');

-- قائد المشروع يعتمد أو يعيد
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(exists (select 1 from public.notifications where kind = 'plan.review'), 'قائد المشروع يصله إشعار الخطة');
select test.throws($$select public.decide_plan_part('10000000-0000-0000-0000-000000000001', 'food', 'meals', 'return', '')$$, 'الإعادة تتطلب سبباً');
select public.decide_plan_part('10000000-0000-0000-0000-000000000001', 'food', 'meals', 'return', 'أضف المطاعم المرشحة');
select test.ok((select status = 'returned' and note is not null from public.committee_plan_parts where committee = 'food' and part = 'meals'), 'قائد المشروع يعيد الجزء بملاحظة');

select test.login('00000000-0000-0000-0000-000000000005');
select public.save_plan_item('10000000-0000-0000-0000-000000000001', 'food', 'meals', null, 'غداء اللقاء 2', null, '{}');
select test.ok((select status = 'draft' from public.committee_plan_parts where committee = 'food' and part = 'meals'), 'التعديل بعد الإعادة يرجعه مسودة');
select public.save_plan_item('10000000-0000-0000-0000-000000000001', 'food', 'vendors', null, 'مطعم الوادي', null, '{}');
select public.submit_plan_parts('10000000-0000-0000-0000-000000000001', 'food', '{meals,hospitality,vendors}');
select test.ok((select status = 'done' from public.tasks where project_id = '10000000-0000-0000-0000-000000000001' and action_key = 'committee.plan' and committee = 'food'),
               'رفع كل أجزاء الخطة يُغلق مهمة «رفع خطة اللجنة»')
 where exists (select 1 from public.tasks where project_id = '10000000-0000-0000-0000-000000000001' and action_key = 'committee.plan' and committee = 'food');

select test.login('00000000-0000-0000-0000-000000000004');
select public.decide_plan_part('10000000-0000-0000-0000-000000000001', 'food', 'meals', 'approve', null);
select test.ok((select status = 'approved' from public.committee_plan_parts where committee = 'food' and part = 'meals'), 'قائد المشروع يعتمد الجزء');
select test.throws($$select public.decide_plan_part('10000000-0000-0000-0000-000000000001', 'food', 'meals', 'approve', null)$$, 'لا يُعتمد جزء معتمد مرة ثانية');

select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.delete_plan_item((select id from public.committee_plan_items where title = 'عشاء اللقاء 1'))$$, 'الجزء المعتمد مقفل');

select test.login('00000000-0000-0000-0000-000000000004');
select public.decide_plan_part('10000000-0000-0000-0000-000000000001', 'food', 'meals', 'return', 'نحتاج تعديل العدد');
select test.login('00000000-0000-0000-0000-000000000006');
select public.delete_plan_item((select id from public.committee_plan_items where title = 'عشاء اللقاء 1'));
select test.ok(not exists (select 1 from public.committee_plan_items where title = 'عشاء اللقاء 1'), 'إعادة فتح الجزء المعتمد تسمح بتعديله');

select test.login('00000000-0000-0000-0000-000000000009');
select test.ok(not exists (select 1 from public.committee_plan_items), 'ماي اي لا ترى خطط اللجان');

reset role;
\o
