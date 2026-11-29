-- اختبارات صلاحيات الاعتماد القابلة للتغيير (عامة مع استثناء لمشروع).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

set role authenticated;
select test.login('00000000-0000-0000-0000-000000000002');
create temp table t_ln as select
  (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and name = 'الجوائز') prize,
  (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and committee = 'food') food,
  (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and name = 'الطوارئ') emerg;

-- القيم الافتراضية مطابقة لملف التسليم
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(private.rule('move_normal', '10000000-0000-0000-0000-000000000001') = 'stage_leader'
           and private.rule('move_emergency', null) = 'project_manager' and private.rule('proposal_chain', null) = 'full', 'الافتراضي كما اتُّفق');
select test.ok((select count(*) from public.approval_rules) = 0, 'لا قواعد محفوظة قبل أي تعديل');

-- من يعدّل
select test.throws($$select public.set_approval_rule('move_normal', null, 'project_leader')$$, 'قائد المشروع لا يعدّل الصلاحيات');
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.set_approval_rule('move_normal', '10000000-0000-0000-0000-000000000001', 'project_leader')$$, 'قائد المرحلة لا يستثني مشروعاً');
select test.login('00000000-0000-0000-0000-000000000002');
select test.throws($$select public.set_approval_rule('move_normal', null, 'anyone')$$, 'خيار غير صالح');
select test.throws($$select public.set_approval_rule('nothing', null, 'x')$$, 'نقطة غير معروفة');
select test.throws($$select public.set_approval_rule('proposal_chain', '10000000-0000-0000-0000-000000000001', 'skip_top')$$, 'مسار المقترح عام فقط');
select test.throws($$select public.set_approval_rule('move_normal', null, null)$$, 'القاعدة العامة لا تُفرَّغ');

-- استثناء مشروع: قائد المشروع ينفّذ المناقلة مباشرة
select public.set_approval_rule('move_normal', '10000000-0000-0000-0000-000000000001', 'project_leader');
select test.ok(exists (select 1 from public.audit_log where action = 'settings.approval_rule'), 'التعديل في سجل التدقيق');
select test.login('00000000-0000-0000-0000-000000000004');
create temp table t_pl as select (select planned from public.budget_lines where id = (select prize from t_ln)) prize,
                                 (select planned from public.budget_lines where id = (select food from t_ln)) food;
create temp table t_m1 as select public.request_budget_move('10000000-0000-0000-0000-000000000001', (select prize from t_ln), (select food from t_ln), 10, 'نقل مباشر') id;
select test.ok((select status = 'approved' and decided_by = '00000000-0000-0000-0000-000000000004' from public.budget_moves where id = (select id from t_m1)), 'تُعتمد فوراً');
select test.ok((select planned from public.budget_lines where id = (select prize from t_ln)) = (select prize from t_pl) - 10
           and (select planned from public.budget_lines where id = (select food from t_ln)) = (select food from t_pl) + 10, 'وتتحرك المبالغ');
select test.throws($$select public.request_budget_move('10000000-0000-0000-0000-000000000001', (select prize from t_ln), (select food from t_ln), 1000000, 'كثير')$$,
                   'حتى المباشر لا يتجاوز المتاح');

-- الطوارئ ما زالت لمدير المشاريع في هذا المشروع
create temp table t_m2 as select public.request_budget_move('10000000-0000-0000-0000-000000000001', (select emerg from t_ln), (select food from t_ln), 5, 'طارئ') id;
select test.ok((select status = 'pending' from public.budget_moves where id = (select id from t_m2)), 'الطوارئ لم تتغير');

-- قاعدة عامة: الطوارئ يعتمدها قائد المرحلة
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.decide_budget_move((select id from t_m2), true)$$, 'قبل التعديل: ليست لقائد المرحلة');
select test.login('00000000-0000-0000-0000-000000000002');
select public.set_approval_rule('move_emergency', null, 'stage_leader');
select test.login('00000000-0000-0000-0000-000000000003');
select public.decide_budget_move((select id from t_m2), true);
select test.ok((select status = 'approved' from public.budget_moves where id = (select id from t_m2)), 'بعد التعديل: يعتمدها قائد المرحلة');

-- إلغاء الاستثناء يرجع للقاعدة العامة
select test.login('00000000-0000-0000-0000-000000000002');
select public.set_approval_rule('move_normal', '10000000-0000-0000-0000-000000000001', null);
select test.login('00000000-0000-0000-0000-000000000004');
create temp table t_m3 as select public.request_budget_move('10000000-0000-0000-0000-000000000001', (select prize from t_ln), (select food from t_ln), 5, 'بعد الإلغاء') id;
select test.ok((select status = 'pending' from public.budget_moves where id = (select id from t_m3)), 'رجعت تحتاج اعتماد قائد المرحلة');
select public.cancel_budget_move((select id from t_m3));

-- مدير المشاريع فقط يعتمد المناقلات العادية
select test.login('00000000-0000-0000-0000-000000000002');
select public.set_approval_rule('move_normal', null, 'project_manager');
select test.login('00000000-0000-0000-0000-000000000004');
create temp table t_m4 as select public.request_budget_move('10000000-0000-0000-0000-000000000001', (select prize from t_ln), (select food from t_ln), 5, 'للمدير') id;
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.decide_budget_move((select id from t_m4), true)$$, 'قائد المرحلة خرج من الاعتماد');
select test.login('00000000-0000-0000-0000-000000000002');
select public.decide_budget_move((select id from t_m4), true);

-- الفواتير: قائد المرحلة يعتمد إن سمحت القاعدة، ولا يعتمد فاتورته
select test.login('00000000-0000-0000-0000-000000000005');
create temp table t_inv as select public.submit_invoice(null, (select food from t_ln), 'سوق الخضار', 20, 0, 'non_tax', null, 'personal', null, '2027-01-03',
  'projects/10000000-0000-0000-0000-000000000001/invoices/r.jpg', 'r.jpg', null) id;
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.decide_invoice((select id from t_inv), 'approve')$$, 'قبل التعديل: الفواتير للمحاسب');
select test.login('00000000-0000-0000-0000-000000000002');
select public.set_approval_rule('invoice_approval', '10000000-0000-0000-0000-000000000001', 'accountant_or_stage');
select test.login('00000000-0000-0000-0000-000000000003');
select public.decide_invoice((select id from t_inv), 'approve');
select test.ok((select status = 'approved' from public.invoices where id = (select id from t_inv)), 'قائد المرحلة اعتمدها');
create temp table t_inv2 as select public.submit_invoice(null, (select prize from t_ln), 'متجر', 5, 0, 'non_tax', null, 'personal', null, '2027-01-03',
  'projects/10000000-0000-0000-0000-000000000001/invoices/s.jpg', 's.jpg', null) id;
select test.throws($$select public.decide_invoice((select id from t_inv2), 'approve')$$, 'لا يعتمد فاتورته بنفسه');

-- الخطط والانتقال بين المراحل
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(private.can_decide_plan('10000000-0000-0000-0000-000000000001') and private.can_decide_advance('10000000-0000-0000-0000-000000000001') = false, 'الافتراضي: قائد المشروع يعتمد الخطط لا الانتقال');
select test.login('00000000-0000-0000-0000-000000000002');
select public.set_approval_rule('plan_approval', '10000000-0000-0000-0000-000000000001', 'stage_leader');
select public.set_approval_rule('phase_advance', null, 'project_manager');
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(not private.can_decide_plan('10000000-0000-0000-0000-000000000001'), 'بعد التعديل: الخطط ليست لقائد المشروع');
select test.login('00000000-0000-0000-0000-000000000003');
select test.ok(private.can_decide_plan('10000000-0000-0000-0000-000000000001') and not private.can_decide_advance('10000000-0000-0000-0000-000000000001'),
               'قائد المرحلة يعتمد الخطط، والانتقال صار لمدير المشاريع');
select test.login('00000000-0000-0000-0000-000000000002');
select test.ok(private.can_decide_advance('10000000-0000-0000-0000-000000000001'), 'مدير المشاريع يعتمد الانتقال');

-- القراءة: الداخليون يرون القواعد، والمصمم الخارجي لا
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) from public.approval_rules) > 0, 'المشرف يرى القواعد');
select test.login('00000000-0000-0000-0000-000000000009');
select test.ok((select count(*) from public.approval_rules) = 0, 'المصمم الخارجي لا يراها');

reset role;
delete from public.approval_rules;
\o
