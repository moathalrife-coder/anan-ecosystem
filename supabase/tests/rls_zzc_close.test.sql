-- اختبارات قائمة الإغلاق وطلب الإغلاق واعتماده وقفل المشروع وإعادة فتحه.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

reset role;
create temp table t_cl as select status, current_phase from public.projects where id = '10000000-0000-0000-0000-000000000001';
create temp table t_cl_tasks as select id, status from public.tasks where project_id = '10000000-0000-0000-0000-000000000001';
grant select on t_cl, t_cl_tasks to public;
update public.projects set status = 'active', current_phase = 5 where id = '10000000-0000-0000-0000-000000000001';
insert into public.project_requirements (id, project_id, section, phase, title, mode, auto_event, owner_label) values
  ('7c000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'boys', 6, 'العهد مسوّاة', 'auto', 'custody.settled', 'المحاسب'),
  ('7c000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'boys', 6, 'التقييم الختامي مكتمل', 'auto', 'evaluation.complete', 'قائد المشروع'),
  ('7c000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'boys', 6, 'التقرير الختامي معتمد', 'auto', 'report.approved', 'قائد المرحلة');
insert into public.tasks (id, project_id, title, assignee_id, outputs) values
  ('7c000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'مهمة مفتوحة للإغلاق', '00000000-0000-0000-0000-000000000005', '[{"type":"text"}]');
insert into public.project_changes (id, project_id, kind, title, reason, status, requested_by) values
  ('7c000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', 'other', 'تغيير معلّق', 'سبب التغيير', 'pending',
   '00000000-0000-0000-0000-000000000004');
set role authenticated;

-- قبل المرحلة 6 لا إغلاق
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.request_project_close('10000000-0000-0000-0000-000000000001', null, '[]')$$, 'لا إغلاق قبل المرحلة 6');
reset role;
update public.projects set current_phase = 6 where id = '10000000-0000-0000-0000-000000000001';
set role authenticated;

-- قائمة الإغلاق
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok(((public.project_close_state('10000000-0000-0000-0000-000000000001') ->> 'changes')::int = 1), 'عضو الفريق يرى قائمة الإغلاق');
select test.throws($$select public.request_project_close('10000000-0000-0000-0000-000000000001', null, '[]')$$, 'عضو الفريق لا يطلب الإغلاق');
select test.login('00000000-0000-0000-0000-000000000012');
select test.throws($$select public.project_close_state('10000000-0000-0000-0000-000000000001')$$, 'من خارج المشروع لا يرى قائمة الإغلاق');

-- الطلب المعلّق يمنع، ولا استثناء له
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.request_project_close('10000000-0000-0000-0000-000000000001', null,
  '[{"requirement_id":"7c000000-0000-0000-0000-000000000002","reason":"سبب"},{"requirement_id":"7c000000-0000-0000-0000-000000000003","reason":"سبب"}]')$$,
  'طلب تغيير معلّق يمنع الإغلاق');
reset role;
update public.project_changes set status = 'cancelled' where id = '7c000000-0000-0000-0000-0000000000c1';
-- فواتير من اختبارات المالية: واحدة بانتظار الاعتماد وواحدة لم يُصرف مبلغها لصاحبها
create temp table t_cl_inv as select id, status, reimbursed_at from public.invoices where project_id = '10000000-0000-0000-0000-000000000001';
select test.ok((select (b ->> 'invoices')::int > 0 and (b ->> 'reimburse')::int > 0
                  from (select private.close_blockers('10000000-0000-0000-0000-000000000001') b) x),
               'قائمة الإغلاق تعدّ الفواتير المعلّقة وغير المصروفة');
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.request_project_close('10000000-0000-0000-0000-000000000001', null,
  '[{"requirement_id":"7c000000-0000-0000-0000-000000000002","reason":"سبب"},{"requirement_id":"7c000000-0000-0000-0000-000000000003","reason":"سبب"}]')$$,
  'فاتورة معلّقة تمنع الإغلاق');
reset role;
update public.invoices set status = 'cancelled' where project_id = '10000000-0000-0000-0000-000000000001' and status in ('pending', 'returned');
update public.invoices set reimbursed_at = now()
 where project_id = '10000000-0000-0000-0000-000000000001' and status = 'approved' and pay_method = 'personal' and reimbursed_at is null;
set role authenticated;

-- المتطلبات الناقصة تحتاج استثناءً بسبب
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.request_project_close('10000000-0000-0000-0000-000000000001', null, '[]')$$, 'المتطلب الناقص بلا استثناء يمنع');
select test.throws($$select public.request_project_close('10000000-0000-0000-0000-000000000001', null,
  '[{"requirement_id":"7c000000-0000-0000-0000-000000000002","reason":"سبب مقبول"},{"requirement_id":"7c000000-0000-0000-0000-000000000003","reason":"x"}]')$$,
  'الاستثناء بلا سبب كافٍ لا يُقبل');
select public.request_project_close('10000000-0000-0000-0000-000000000001', 'انتهى البرنامج',
  '[{"requirement_id":"7c000000-0000-0000-0000-000000000002","reason":"لم يُجمع التقييم"},{"requirement_id":"7c000000-0000-0000-0000-000000000003","reason":"التقرير لاحقاً"}]');
reset role;
select test.ok((select done_at is not null from public.project_requirements where id = '7c000000-0000-0000-0000-000000000001'),
               'بلا عهدة مفتوحة يكتمل «العهد مسوّاة» تلقائياً');
select test.ok((select status = 'pending' and jsonb_array_length(exceptions) = 2 from public.project_closures
                 where project_id = '10000000-0000-0000-0000-000000000001'), 'طلب الإغلاق محفوظ باستثناءاته');
select test.ok(exists (select 1 from public.notifications where kind = 'project.close_request' and user_id = '00000000-0000-0000-0000-000000000003'),
               'قائد المرحلة يصله طلب الإغلاق');
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.request_project_close('10000000-0000-0000-0000-000000000001', null, '[]')$$, 'لا طلبان معلّقان');
select test.throws($$select public.decide_project_close('10000000-0000-0000-0000-000000000001', true, null)$$, 'قائد المشروع لا يعتمد طلبه');

-- الإلغاء ثم الطلب من جديد
select public.cancel_project_close('10000000-0000-0000-0000-000000000001');
select public.request_project_close('10000000-0000-0000-0000-000000000001', null,
  '[{"requirement_id":"7c000000-0000-0000-0000-000000000002","reason":"لم يُجمع التقييم"},{"requirement_id":"7c000000-0000-0000-0000-000000000003","reason":"التقرير لاحقاً"}]');

-- القرار
select test.login('00000000-0000-0000-0000-000000000010');
select test.throws($$select public.decide_project_close('10000000-0000-0000-0000-000000000001', true, null)$$, 'قائد مرحلة البنات لا يعتمد إغلاق البنين');
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.decide_project_close('10000000-0000-0000-0000-000000000001', false, '')$$, 'الإعادة تحتاج سبباً');
select public.decide_project_close('10000000-0000-0000-0000-000000000001', false, 'اجمع التقييم أولاً');
select test.ok((select status = 'active' from public.projects where id = '10000000-0000-0000-0000-000000000001'), 'الإعادة لا تغلق المشروع');
select test.login('00000000-0000-0000-0000-000000000004');
select public.request_project_close('10000000-0000-0000-0000-000000000001', null,
  '[{"requirement_id":"7c000000-0000-0000-0000-000000000002","reason":"لم يُجمع التقييم"},{"requirement_id":"7c000000-0000-0000-0000-000000000003","reason":"التقرير لاحقاً"}]');
select test.login('00000000-0000-0000-0000-000000000003');
select public.decide_project_close('10000000-0000-0000-0000-000000000001', true, null);
reset role;
select test.ok((select status = 'closed' and closed_at is not null and closed_by = '00000000-0000-0000-0000-000000000003'
                 from public.projects where id = '10000000-0000-0000-0000-000000000001'), 'الاعتماد يغلق المشروع');
select test.ok((select status = 'cancelled' from public.tasks where id = '7c000000-0000-0000-0000-0000000000a1'), 'المهام المفتوحة تُقفل عند الإغلاق');
select test.ok((select count(*) = 2 from public.project_requirements
                 where project_id = '10000000-0000-0000-0000-000000000001' and phase = 6 and exception_note is not null),
               'الاستثناءات تُسجَّل على المتطلبات');
select test.ok(exists (select 1 from public.audit_log where action = 'project.close'), 'الإغلاق في سجل التدقيق');
select test.ok(exists (select 1 from public.notifications where kind = 'project.close_decision' and user_id = '00000000-0000-0000-0000-000000000004'),
               'قائد المشروع يصله إشعار الإغلاق');

-- القفل: لا يتغير شيء في المشروع المغلق
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000002');
select test.throws($$insert into public.tasks (project_id, title, assignee_id, outputs)
                     values ('10000000-0000-0000-0000-000000000001', 'مهمة بعد الإغلاق', '00000000-0000-0000-0000-000000000005', '[{"type":"text"}]')$$,
                   'لا مهام جديدة في مشروع مغلق');
select test.throws($$update public.projects set name = 'اسم جديد' where id = '10000000-0000-0000-0000-000000000001'$$,
                   'بطاقة المشروع المغلق لا تتغير');
select test.throws($$update public.projects set status = 'active' where id = '10000000-0000-0000-0000-000000000001'$$,
                   'إعادة الفتح لا تتم بتعديل مباشر');
select test.throws($$select public.save_report('10000000-0000-0000-0000-000000000001', array['نقطة'], array['نقطة'], null)$$,
                   'التقرير لا يتغير بعد الإغلاق');
reset role;
select test.throws($$delete from public.tasks where id = '7c000000-0000-0000-0000-0000000000a1'$$, 'القفل يمنع الحذف أيضاً');
select test.throws($$update public.project_requirements set done_at = null where id = '7c000000-0000-0000-0000-000000000001'$$,
                   'المتطلبات لا تتغير بعد الإغلاق');
set role authenticated;

-- إعادة الفتح لمدير المشاريع وحده بسبب
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.reopen_project('10000000-0000-0000-0000-000000000001', 'خطأ في فاتورة')$$, 'قائد المرحلة لا يعيد الفتح');
select test.login('00000000-0000-0000-0000-000000000002');
select test.throws($$select public.reopen_project('10000000-0000-0000-0000-000000000001', '')$$, 'إعادة الفتح تحتاج سبباً');
select public.reopen_project('10000000-0000-0000-0000-000000000001', 'تصحيح فاتورة متأخرة');
reset role;
select test.ok((select status = 'active' and current_phase = 6 and closed_at is null from public.projects
                 where id = '10000000-0000-0000-0000-000000000001'), 'إعادة الفتح تعيد المشروع للمرحلة 6');
select test.ok(exists (select 1 from public.project_closures where kind = 'reopen' and note = 'تصحيح فاتورة متأخرة'), 'سبب إعادة الفتح محفوظ');
select test.ok(exists (select 1 from public.audit_log where action = 'project.reopen'), 'إعادة الفتح في سجل التدقيق');
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select test.affects_none($$update public.project_closures set status = 'approved'$$, 'لا تعديل مباشر على طلبات الإغلاق');
select test.throws($$select public.reopen_project('10000000-0000-0000-0000-000000000001', 'سبب')$$, 'لا يُعاد فتح مشروع جارٍ');

set role anon;
select test.throws($$select public.project_close_state('10000000-0000-0000-0000-000000000001')$$, 'الزائر لا يرى قائمة الإغلاق');

-- تنظيف
reset role;
delete from public.project_closures where project_id = '10000000-0000-0000-0000-000000000001';
update public.invoices i set status = x.status, reimbursed_at = x.reimbursed_at from t_cl_inv x
 where x.id = i.id and (i.status is distinct from x.status or i.reimbursed_at is distinct from x.reimbursed_at);
delete from public.tasks where id = '7c000000-0000-0000-0000-0000000000a1';
delete from public.project_changes where id = '7c000000-0000-0000-0000-0000000000c1';
delete from public.project_requirements where id in ('7c000000-0000-0000-0000-000000000001', '7c000000-0000-0000-0000-000000000002',
                                                     '7c000000-0000-0000-0000-000000000003');
update public.tasks t set status = x.status from t_cl_tasks x where x.id = t.id and t.status is distinct from x.status;
update public.projects p set status = t.status, current_phase = t.current_phase from t_cl t
 where p.id = '10000000-0000-0000-0000-000000000001';
\o
