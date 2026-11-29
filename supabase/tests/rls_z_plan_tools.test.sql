-- اختبارات أدوات الخطط: سياق الخطة، ونسخ العناصر.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

set role authenticated;

select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((public.plan_context('10000000-0000-0000-0000-000000000001') ->> 'team')::int >= 2, 'عضو اللجنة يرى سياق الخطة (عدد الفريق)');

select test.login('00000000-0000-0000-0000-000000000009');
select test.throws($$select public.plan_context('10000000-0000-0000-0000-000000000001')$$, 'من لا يرى المشروع لا يرى سياق خطته');

-- النسخ من لقاء إلى لقاء
select test.login('00000000-0000-0000-0000-000000000006');
create temp table t_before as select count(*) n from public.committee_plan_items where committee = 'food' and part = 'meals';
select public.copy_plan_items('10000000-0000-0000-0000-000000000001', 'food', 'meals',
  array(select id from public.committee_plan_items where committee = 'food' and part = 'meals'),
  (select id from public.meetings where project_id = '10000000-0000-0000-0000-000000000001' limit 1));
select test.ok((select count(*) from public.committee_plan_items where committee = 'food' and part = 'meals') = 2 * (select n from t_before),
               'عضو اللجنة ينسخ عناصر الخطة إلى لقاء');
select test.ok((select status = 'draft' from public.committee_plan_parts where committee = 'food' and part = 'meals'), 'النسخ في جزء مُعاد يرجعه مسودة');
select test.throws($$select public.copy_plan_items('10000000-0000-0000-0000-000000000001', 'food', 'meals',
  array(select id from public.committee_plan_items where committee = 'food' and part = 'hospitality'), null)$$, 'لا يُنسخ عنصر من جزء آخر');
select test.throws($$select public.copy_plan_items('10000000-0000-0000-0000-000000000001', 'food', 'meals', '{}', null)$$, 'النسخ يتطلب عناصر');

select test.login('00000000-0000-0000-0000-000000000040');
select test.throws($$select public.copy_plan_items('10000000-0000-0000-0000-000000000001', 'food', 'meals',
  array(select id from public.committee_plan_items where committee = 'food' and part = 'meals'), null)$$, 'عضو لجنة أخرى لا ينسخ في خطة التغذية');

reset role;
\o
