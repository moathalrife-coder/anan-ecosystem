-- اختبارات سجل التغييرات وطلبات تعديل البطاقة.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

reset role;
create temp table t_prev as select status, name, target_count from public.projects where id = '10000000-0000-0000-0000-000000000001';
grant select on t_prev to public;
update public.projects set status = 'active' where id = '10000000-0000-0000-0000-000000000001';
delete from public.notifications where kind like 'change.%';
set role authenticated;

-- التسجيل
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.record_change('10000000-0000-0000-0000-000000000001', 'team', 'اعتذار مشرف', 'أ', 'ب', 'ظرف عائلي', '{food}')$$,
                   'المشرف لا يسجّل تغييراً');
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.record_change('10000000-0000-0000-0000-000000000001', 'budget', 'مناقلة', 'أ', 'ب', 'سبب كاف', '{}')$$,
                   'الميزانية لا تُسجَّل يدوياً (تأتي من المناقلات)');
select test.throws($$select public.record_change('10000000-0000-0000-0000-000000000001', 'team', 'اعتذار مشرف', 'أ', 'ب', 'ظرف', '{nobody}')$$,
                   'من يتأثر بقيمة غير معروفة يُرفض');
select test.ok(public.record_change('10000000-0000-0000-0000-000000000001', 'team', 'اعتذار مشرف', 'مشرف أ', 'مشرف ب', 'ظرف عائلي', '{food}') is not null,
               'قائد المشروع يسجّل تغيير الفريق');
select test.ok((select status = 'recorded' from public.project_changes where title = 'اعتذار مشرف'), 'تغيير الفريق يُسجَّل مباشرة بلا اعتماد');
select test.ok(public.record_change('10000000-0000-0000-0000-000000000001', 'date', 'موعد اللقاء 3', '4:00 م', '3:30 م', 'الاستراحة متاحة حتى 9', '{team,parents}') is not null,
               'قائد المشروع يرفع تغيير موعد');
select test.ok((select status = 'pending' from public.project_changes where title = 'موعد اللقاء 3'), 'تغيير الموعد ينتظر الاعتماد');
select test.throws($$select public.decide_change((select id from public.project_changes where title = 'موعد اللقاء 3'), true, null)$$,
                   'لا يعتمد أحد طلبه');

reset role;
select test.ok((select count(*) = 2 from public.notifications where kind = 'change.recorded'
                  and user_id in ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000006')),
               'التغيير المسجّل يُشعر لجنته');
select test.ok(exists (select 1 from public.notifications where kind = 'change.pending' and user_id = '00000000-0000-0000-0000-000000000003'),
               'التغيير المنتظر يُشعر قائد المرحلة');
select test.ok(exists (select 1 from public.audit_log where action = 'change.record'), 'التسجيل في سجل التدقيق');
set role authenticated;

-- الرؤية
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) = 2 from public.project_changes where project_id = '10000000-0000-0000-0000-000000000001' and kind <> 'budget'), 'الفريق يرى السجل');
select test.login('00000000-0000-0000-0000-000000000012');
select test.ok((select count(*) = 0 from public.project_changes), 'من خارج المشروع لا يرى السجل');
select test.login('00000000-0000-0000-0000-000000000010');
select test.ok((select count(*) = 0 from public.project_changes), 'قائد مرحلة البنات لا يرى سجل البنين');
select test.affects_none($$update public.project_changes set status = 'approved'$$, 'لا تعديل مباشر على السجل');

-- القرار
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.decide_change((select id from public.project_changes where title = 'موعد اللقاء 3'), false, '')$$,
                   'الرفض يحتاج سبباً');
select public.decide_change((select id from public.project_changes where title = 'موعد اللقاء 3'), true, null);
select test.ok((select status = 'pending' and step = 'pm' and stage_by = '00000000-0000-0000-0000-000000000003' from public.project_changes where title = 'موعد اللقاء 3'),
               'اعتماد قائد المرحلة خطوة أولى، ثم ينتقل لمدير المشاريع');
select test.throws($$select public.decide_change((select id from public.project_changes where title = 'موعد اللقاء 3'), true, null)$$,
                   'قائد المرحلة لا يعتمد خطوة مدير المشاريع');
reset role;
select test.ok(exists (select 1 from public.notifications where kind = 'change.pending' and user_id = '00000000-0000-0000-0000-000000000002'),
               'بعد اعتماد قائد المرحلة يصل إشعار لمدير المشاريع');
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000002');
select public.decide_change((select id from public.project_changes where title = 'موعد اللقاء 3'), true, null);
select test.ok((select status = 'approved' and decided_by = '00000000-0000-0000-0000-000000000002' from public.project_changes where title = 'موعد اللقاء 3'),
               'مدير المشاريع يعتمد بعد قائد المرحلة');

-- طلب تعديل البطاقة
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.request_card_change('10000000-0000-0000-0000-000000000001', '{"name":"أشبال عنان 6"}', 'بلا تغيير', '{}')$$,
                   'طلب بلا تغيير يُرفض');
select test.throws($$select public.request_card_change('10000000-0000-0000-0000-000000000001', '{"starts_on":"2027-01-10","ends_on":"2027-01-01"}', 'تواريخ', '{}')$$,
                   'النهاية قبل البداية تُرفض');
select test.throws($$select public.request_card_change('10000000-0000-0000-0000-000000000001', '{"owner":"x"}', 'حقل غريب', '{}')$$,
                   'حقل غير معروف يُرفض');
select test.ok(public.request_card_change('10000000-0000-0000-0000-000000000001', '{"name":"أشبال عنان 6 (معدّل)","target_count":50}', 'زيادة المقاعد', '{team}') is not null,
               'قائد المشروع يطلب تعديل البطاقة');
select test.ok((select name = 'أشبال عنان 6' from public.projects where id = '10000000-0000-0000-0000-000000000001'),
               'البطاقة لا تتغير قبل الاعتماد');
select test.throws($$select public.request_card_change('10000000-0000-0000-0000-000000000001', '{"target_count":60}', 'طلب ثان', '{}')$$,
                   'لا طلبان معلّقان للبطاقة');
select test.ok((select payload = '{"name":"أشبال عنان 6 (معدّل)","target_count":50}'::jsonb from public.project_changes where kind = 'card'),
               'الطلب يحفظ ما تغيّر فقط');

select test.login('00000000-0000-0000-0000-000000000003');
select public.decide_change((select id from public.project_changes where kind = 'card' and status = 'pending'), true, null);
select test.ok((select name = 'أشبال عنان 6' from public.projects where id = '10000000-0000-0000-0000-000000000001'),
               'لا يُطبَّق تعديل البطاقة بعد اعتماد قائد المرحلة وحده');
select test.login('00000000-0000-0000-0000-000000000002');
select public.decide_change((select id from public.project_changes where kind = 'card' and status = 'pending'), true, null);
select test.ok((select name = 'أشبال عنان 6 (معدّل)' and target_count = 50 from public.projects where id = '10000000-0000-0000-0000-000000000001'),
               'الاعتماد يطبّق التعديل على البطاقة');
select test.ok((select count(*) = 2 from public.project_card_versions where project_id = '10000000-0000-0000-0000-000000000001'),
               'تُحفظ النسخة المعتمدة الأولى والنسخة الجديدة');
select test.ok((select version = 2 from public.project_changes where kind = 'card'), 'التغيير يحمل رقم النسخة');
select test.ok((select data ->> 'name' = 'أشبال عنان 6' from public.project_card_versions where n = 1
                  and project_id = '10000000-0000-0000-0000-000000000001'), 'النسخة 1 كما اعتُمدت');

-- صلاحية الاعتماد قابلة للتغيير
select test.login('00000000-0000-0000-0000-000000000002');
select public.set_approval_rule('change_approval', '10000000-0000-0000-0000-000000000001', 'pm_only');
select test.login('00000000-0000-0000-0000-000000000004');
select public.record_change('10000000-0000-0000-0000-000000000001', 'place', 'مكان اللقاء 4', 'المدرسة', 'قاعة بديلة', 'صيانة في المدرسة', '{logistics}');
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.decide_change((select id from public.project_changes where title = 'مكان اللقاء 4'), true, null)$$,
                   'إذا القاعدة لمدير المشاريع فقائد المرحلة لا يعتمد');
select test.login('00000000-0000-0000-0000-000000000002');
select public.decide_change((select id from public.project_changes where title = 'مكان اللقاء 4'), false, 'القاعة غير مناسبة');
select test.ok((select status = 'rejected' from public.project_changes where title = 'مكان اللقاء 4'), 'مدير المشاريع يرفض بسبب');
select public.set_approval_rule('change_approval', '10000000-0000-0000-0000-000000000001', 'stage_only');
select test.login('00000000-0000-0000-0000-000000000004');
select public.record_change('10000000-0000-0000-0000-000000000001', 'date', 'موعد اللقاء 6', 'السبت', 'الأحد', 'إجازة رسمية', '{}');
select test.login('00000000-0000-0000-0000-000000000003');
select public.decide_change((select id from public.project_changes where title = 'موعد اللقاء 6'), true, null);
select test.ok((select status = 'approved' from public.project_changes where title = 'موعد اللقاء 6'),
               'إذا القاعدة لقائد المرحلة فقط فاعتماده نهائي');
select test.login('00000000-0000-0000-0000-000000000002');
select public.set_approval_rule('change_approval', '10000000-0000-0000-0000-000000000001', null);

-- السحب
select test.login('00000000-0000-0000-0000-000000000004');
select public.record_change('10000000-0000-0000-0000-000000000001', 'date', 'موعد اللقاء 5', 'الخميس', 'الأربعاء', 'تعارض مع اختبار', '{}');
select public.cancel_change((select id from public.project_changes where title = 'موعد اللقاء 5'));
select test.ok((select status = 'cancelled' from public.project_changes where title = 'موعد اللقاء 5'), 'صاحب الطلب يسحبه');

-- المناقلة المعتمدة تدخل السجل تلقائياً
reset role;
insert into public.budget_lines (id, project_id, name, planned) values
  ('70000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', 'بند اختبار أ', 1000),
  ('70000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-000000000001', 'بند اختبار ب', 1000);
insert into public.budget_moves (id, project_id, from_line, to_line, amount, reason, status)
values ('71000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001',
        '70000000-0000-0000-0000-0000000000c1', '70000000-0000-0000-0000-0000000000c2', 500, 'زيادة المسجلين', 'pending');
select test.ok(not exists (select 1 from public.project_changes where move_id = '71000000-0000-0000-0000-0000000000c1'), 'المناقلة المعلّقة لا تدخل السجل');
update public.budget_moves set status = 'approved', decided_at = now() where id = '71000000-0000-0000-0000-0000000000c1';
select test.ok((select kind = 'budget' and status = 'approved' and title like '%500 ر.س' from public.project_changes
                 where move_id = '71000000-0000-0000-0000-0000000000c1'), 'المناقلة المعتمدة تدخل السجل');

-- تنظيف
delete from public.budget_moves where id = '71000000-0000-0000-0000-0000000000c1';
delete from public.budget_lines where id in ('70000000-0000-0000-0000-0000000000c1', '70000000-0000-0000-0000-0000000000c2');
delete from public.project_card_versions where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.project_changes where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.notifications where kind like 'change.%';
update public.projects p set status = t.status, name = t.name, target_count = t.target_count from t_prev t
 where p.id = '10000000-0000-0000-0000-000000000001';
set role authenticated;
