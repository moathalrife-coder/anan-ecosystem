-- اختبارات بنود الميزانية التفصيلية والفواتير وطابور المحاسب.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

set role authenticated;
-- البنود الأولى
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok((select count(*) from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001') = 12,
               'كل مشروع يبدأ ببنود لجانه المفعلة والبنود العامة');
select test.ok((select status = 'draft' from public.project_budgets where project_id = '10000000-0000-0000-0000-000000000001'),
               'الميزانية التفصيلية تبدأ مسودة');
create temp table t_l as select
  (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and committee = 'food') food,
  (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and name = 'الجوائز') prize;

select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.save_budget_line('10000000-0000-0000-0000-000000000001', (select food from t_l), null, null, 900)$$,
                   'عضو اللجنة لا يوزع الميزانية');
select test.login('00000000-0000-0000-0000-000000000004');
select public.save_budget_line('10000000-0000-0000-0000-000000000001', (select food from t_l), null, null, 500);
select public.save_budget_line('10000000-0000-0000-0000-000000000001', (select prize from t_l), null, null, 200, 'دروع');
create temp table t_new as select public.save_budget_line('10000000-0000-0000-0000-000000000001', null, 'المواصلات', null, 100) id;
select test.throws($$select public.save_budget_line('10000000-0000-0000-0000-000000000001', null, 'المواصلات', null, 50)$$, 'لا يتكرر البند');
select test.throws($$select public.save_budget_line('10000000-0000-0000-0000-000000000001', (select food from t_l), null, null, -1)$$, 'لا مبلغ سالب');
select public.delete_budget_line((select id from t_new));
select test.ok(not exists (select 1 from public.budget_lines where id = (select id from t_new)), 'قائد المشروع يحذف بنداً بلا فواتير');

-- الفواتير
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.submit_invoice(null, (select prize from t_l), 'محل الدروع', 100, 0, 'non_tax', null, 'personal', null, '2027-01-01',
                   'projects/10000000-0000-0000-0000-000000000001/invoices/a.jpg', 'a.jpg', null)$$, 'عضو اللجنة لا يرفع على بند عام');
select test.throws($$select public.submit_invoice(null, (select food from t_l), 'البيك', 100, 15, 'tax', null, 'personal', null, '2027-01-01',
                   null, null, null)$$, 'الفاتورة تحتاج صورتها');
select test.throws($$select public.submit_invoice(null, (select food from t_l), 'البيك', 100, 15, 'tax', null, 'personal', null, '2027-01-01',
                   'projects/10000000-0000-0000-0000-000000000002/invoices/a.jpg', 'a.jpg', null)$$, 'مسار الصورة يتبع المشروع');
select test.throws($$select public.submit_invoice(null, (select food from t_l), 'بقالة', 30, 0, 'none', null, 'personal', null, '2027-01-01',
                   null, null, null)$$, 'بدون فاتورة يحتاج سبباً');
create temp table t_i1 as select public.submit_invoice(null, (select food from t_l), 'البيك', 100, 15, 'tax', null, 'personal', null, '2027-01-01',
  'projects/10000000-0000-0000-0000-000000000001/invoices/a.jpg', 'a.jpg', null) id;
create temp table t_i2 as select public.submit_invoice(null, (select food from t_l), 'بقالة الحي', 30, 9, 'none', 'بائع متجول', 'personal', null, '2027-01-01',
  null, null, null) id;
select test.ok((select total = 115 and status = 'pending' and payer_id = '00000000-0000-0000-0000-000000000006' and project_name = 'أشبال عنان 6'
                  from public.invoices where id = (select id from t_i1)), 'الإجمالي يُحسب، والدافع شخصياً رافعها');
select test.ok((select vat = 0 from public.invoices where id = (select id from t_i2)), 'لا ضريبة على غير الضريبية');
select test.ok((select private.line_remaining((select food from t_l))) = 355, 'المتبقي يخصم المعتمد والمحجوز');
select test.throws($$select public.decide_invoice((select id from t_i1), 'approve')$$, 'العضو لا يعتمد فاتورته');

select test.login('00000000-0000-0000-0000-000000000007');
select test.ok(exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-000000000007' and kind = 'invoice.new'), 'المحاسب يصله إشعار');
select test.ok((select count(*) from public.invoices where status = 'pending') = 2, 'المحاسب يرى الطابور');
select test.ok(public.approve_invoices(array[(select id from t_i1), (select id from t_i2)]) = 1, 'الاعتماد الجماعي للسليمة فقط');
select test.ok((select status = 'approved' and decided_by = '00000000-0000-0000-0000-000000000007' from public.invoices where id = (select id from t_i1)), 'اعتُمدت السليمة');
select test.throws($$select public.decide_invoice((select id from t_i2), 'return')$$, 'الإعادة تحتاج سبباً');
select public.decide_invoice((select id from t_i2), 'return', 'أرفق صورة الإيصال');
select test.throws($$select public.decide_invoice((select id from t_i2), 'approve')$$, 'لا قرار على غير المنتظرة');

select test.login('00000000-0000-0000-0000-000000000006');
select test.ok(exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-000000000006' and kind = 'invoice.decision'), 'الرافع يصله القرار');
select test.throws($$select public.submit_invoice((select id from t_i1), (select food from t_l), 'البيك', 1, 0, 'non_tax', null, 'personal', null, null,
                   'projects/10000000-0000-0000-0000-000000000001/invoices/b.jpg', 'b.jpg', null)$$, 'لا تُعدَّل المعتمدة');
select public.submit_invoice((select id from t_i2), (select food from t_l), 'بقالة الحي', 30, 0, 'non_tax', null, 'personal', null, '2027-01-01',
  'projects/10000000-0000-0000-0000-000000000001/invoices/c.jpg', 'c.jpg', null);
select test.ok((select status = 'pending' and kind = 'non_tax' and no_doc_reason is null from public.invoices where id = (select id from t_i2)), 'المعادة تُصحح وتعود للطابور');
select test.throws($$select public.cancel_invoice((select id from t_i1))$$, 'لا تُسحب المعتمدة');
select public.cancel_invoice((select id from t_i2));
select test.ok((select private.line_remaining((select food from t_l))) = 385, 'المسحوبة لا تُحسب');

-- اعتماد الميزانية
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.save_budget_line('10000000-0000-0000-0000-000000000001', (select food from t_l), null, null, 100)$$,
                   'لا ينزل البند تحت مصروفه');
select test.throws($$select public.delete_budget_line((select food from t_l))$$, 'لا يُحذف بند عليه فواتير');
reset role;
update public.project_budgets set cap = 600 where project_id = '10000000-0000-0000-0000-000000000001';
insert into public.project_requirements (project_id, phase, title, mode, auto_event, owner_label, sort)
values ('10000000-0000-0000-0000-000000000001', 4, 'الميزانية التفصيلية', 'auto', 'budget.detailed', 'قائد المشروع', 98);
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.finalize_budget('10000000-0000-0000-0000-000000000001')$$, 'لا تُعتمد فوق المعتمد في المقترح');
select public.save_budget_line('10000000-0000-0000-0000-000000000001', (select prize from t_l), null, null, 100, 'دروع');
select public.finalize_budget('10000000-0000-0000-0000-000000000001');
select test.ok((select status = 'final' from public.project_budgets where project_id = '10000000-0000-0000-0000-000000000001'), 'اعتُمدت الميزانية');
select test.ok((select bool_and(done_at is not null) from public.project_requirements
                 where auto_event = 'budget.detailed' and project_id = '10000000-0000-0000-0000-000000000001'), 'اعتمادها يكمل متطلبها');
select test.throws($$select public.save_budget_line('10000000-0000-0000-0000-000000000001', (select prize from t_l), null, null, 50)$$,
                   'بعد الاعتماد التعديل بالمناقلة');
select test.login('00000000-0000-0000-0000-000000000003');
select test.ok(exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-000000000003' and kind = 'budget.final'), 'قائد المرحلة يصله الاعتماد');

-- من لا يرى
select test.login('00000000-0000-0000-0000-000000000009');
select test.ok((select count(*) from public.invoices) = 0 and (select count(*) from public.budget_lines) = 0, 'ماي اي لا ترى المالية');
select test.login('00000000-0000-0000-0000-000000000010');
select test.ok((select count(*) from public.invoices) = 0, 'قسم البنات لا يرى فواتير البنين');
select test.throws($$select public.decide_invoice((select id from t_i1), 'reject', 'لا لا')$$, 'غير المحاسب لا يقرر');

reset role;
select test.ok((select count(*) from public.audit_log where action like 'invoice.%') >= 5, 'كل عملية مالية في سجل التدقيق');
\o
