-- اختبارات سجل أحداث الأرشيف.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

reset role;
insert into public.project_changes (id, project_id, kind, title, reason, status, requested_by, decided_at) values
  ('7d000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', 'place', 'مكان اللقاء الثالث', 'صيانة المدرسة', 'recorded',
   '00000000-0000-0000-0000-000000000004', now());
insert into public.custody_transfers (id, section, from_id, to_id, project_id, amount, purpose, status, created_by, answered_at) values
  ('7d000000-0000-0000-0000-0000000000d1', 'boys', '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004',
   '10000000-0000-0000-0000-000000000001', 700, 'عهدة الأرشيف', 'received', '00000000-0000-0000-0000-000000000003', now());
set role authenticated;

select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(exists (select 1 from public.project_timeline('10000000-0000-0000-0000-000000000001') where code = 'change' and label = 'مكان اللقاء الثالث'),
               'السجل يعرض التغييرات المسجلة');
select test.ok(exists (select 1 from public.project_timeline('10000000-0000-0000-0000-000000000001') where code = 'custody' and amount = 700),
               'قائد المشروع يرى العهد في السجل');

select test.login('00000000-0000-0000-0000-000000000006');
select test.ok(exists (select 1 from public.project_timeline('10000000-0000-0000-0000-000000000001') where code = 'change'),
               'عضو الفريق يرى سجل المشروع');
select test.ok(not exists (select 1 from public.project_timeline('10000000-0000-0000-0000-000000000001') where cat = 'finance'),
               'عضو الفريق لا يرى المالية في السجل');

select test.login('00000000-0000-0000-0000-000000000012');
select test.throws($$select * from public.project_timeline('10000000-0000-0000-0000-000000000001')$$, 'من خارج المشروع لا يرى السجل');
select test.login('00000000-0000-0000-0000-000000000010');
select test.throws($$select * from public.project_timeline('10000000-0000-0000-0000-000000000001')$$, 'قائد مرحلة البنات لا يرى سجل البنين');

set role anon;
select test.throws($$select * from public.project_timeline('10000000-0000-0000-0000-000000000001')$$, 'الزائر لا يرى السجل');

-- تنظيف
reset role;
delete from public.project_changes where id = '7d000000-0000-0000-0000-0000000000c1';
delete from public.custody_transfers where id = '7d000000-0000-0000-0000-0000000000d1';
\o
