-- قراءة الملف الصحي تُسجَّل في سجل التدقيق (مرة كل ساعة لكل شخص ومشروع)
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null
reset role;
insert into public.participants (id, project_id, section, name) values
  ('70000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 'boys', 'مشارك صحي');
insert into public.participant_health (participant_id, project_id, section, allergy)
values ('70000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 'boys', 'حساسية فول سوداني');

set role authenticated;
select test.login('00000000-0000-0000-0000-000000000003');
select test.ok(exists (select 1 from public.project_health('10000000-0000-0000-0000-000000000001') where allergy = 'حساسية فول سوداني'),
               'قائد المرحلة يقرأ الملف الصحي عبر الدالة');
select count(*) from public.project_health('10000000-0000-0000-0000-000000000001');
select test.ok(not exists (select 1 from public.participant_health), 'لا قراءة مباشرة للجدول');
reset role;
select test.ok((select count(*) = 1 from public.audit_log where action = 'health.view' and entity_id = '10000000-0000-0000-0000-000000000001'
                 and actor_id = '00000000-0000-0000-0000-000000000003'),
               'القراءة سُجلت باسم من فتح، مرة واحدة في الساعة');

set role authenticated;
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok(not exists (select 1 from public.project_health('10000000-0000-0000-0000-000000000001')), 'من لا يحق له لا يرى شيئاً');
reset role;
select test.ok(not exists (select 1 from public.audit_log where action = 'health.view' and actor_id = '00000000-0000-0000-0000-000000000006'),
               'ولا يُسجَّل له فتح');

-- تنظيف
delete from public.participants where id = '70000000-0000-0000-0000-0000000000e1';
\o
