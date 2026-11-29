-- اختبارات سلسلة العهد والتسوية والمناقلات والاسترداد.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

set role authenticated;
-- من الخزينة إلى قائد المرحلة
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.send_custody('org', null, '00000000-0000-0000-0000-000000000003', null, 5000, 'عهدة الفصل')$$, 'المشرف لا يصدر عهدة');
select test.login('00000000-0000-0000-0000-000000000007');
select test.throws($$select public.send_custody('org', null, '00000000-0000-0000-0000-000000000006', null, 5000, 'عهدة الفصل')$$, 'عهدة المرحلة لقائد مرحلة');
create temp table t_c1 as select public.send_custody('org', null, '00000000-0000-0000-0000-000000000003', null, 5000, 'عهدة الفصل') id;
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.answer_custody((select id from t_c1), true)$$, 'لا يؤكد الاستلام غير صاحبه');
select test.login('00000000-0000-0000-0000-000000000003');
select test.ok(exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-000000000003' and kind = 'custody.new'), 'المستلم يصله إشعار');
select public.answer_custody((select id from t_c1), true);
select test.ok((select balance = 5000 from public.custody_accounts() where holder_id = '00000000-0000-0000-0000-000000000003'), 'الرصيد بعد الاستلام');

-- من قائد المرحلة إلى قائد المشروع
select test.throws($$select public.send_custody('own', null, '00000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 6000, 'عهدة المشروع')$$,
                   'لا يحوّل أكثر من رصيده');
select test.throws($$select public.send_custody('own', null, '00000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001', 100, 'x y')$$,
                   'المستلم من فريق المشروع');
create temp table t_c2 as select public.send_custody('own', null, '00000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 2000, 'عهدة المشروع') id;
select test.ok((select balance = 3000 and pending_out = 2000 from public.custody_accounts() where holder_id = '00000000-0000-0000-0000-000000000003'), 'المعلّق يُخصم من المتاح');
select test.login('00000000-0000-0000-0000-000000000004');
select public.answer_custody((select id from t_c2), true);

-- من قائد المشروع إلى مسؤول اللجنة
create temp table t_c3 as select public.send_custody('own', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 500, 'مشتريات لقاء') id;
select test.login('00000000-0000-0000-0000-000000000005');
select test.throws($$select public.answer_custody((select id from t_c3), false)$$, 'عدم الاستلام يحتاج سبباً');
select public.answer_custody((select id from t_c3), false, 'لم يصلني المبلغ');
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok((select balance = 2000 from public.custody_accounts('10000000-0000-0000-0000-000000000001') where holder_id = '00000000-0000-0000-0000-000000000004'), 'المرفوض يعود للمرسل');
create temp table t_c4 as select public.send_custody('own', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 300, 'مشتريات لقاء') id;
create temp table t_c5 as select public.send_custody('own', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 10, 'تجربة') id;
select public.cancel_custody((select id from t_c5));
select test.login('00000000-0000-0000-0000-000000000005');
select test.throws($$select public.answer_custody((select id from t_c5), true)$$, 'المسحوب لا يُستلم');
select public.answer_custody((select id from t_c4), true);

-- الصرف من العهدة بفاتورة
create temp table t_inv as select public.submit_invoice(null, (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and committee = 'food'),
  'سوق الخضار', 50, 0, 'non_tax', null, 'custody', null, '2027-01-02', 'projects/10000000-0000-0000-0000-000000000001/invoices/d.jpg', 'd.jpg', null) id;
select test.login('00000000-0000-0000-0000-000000000007');
select test.throws($$select public.settle_custody('00000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 300)$$,
                   'لا تسوية وعليها فواتير لم يُبت فيها');
select public.decide_invoice((select id from t_inv), 'approve');
select test.ok((select spent = 50 and balance = 250 from public.custody_accounts() where holder_id = '00000000-0000-0000-0000-000000000005'), 'الفاتورة المعتمدة تُخصم من العهدة');
select test.login('00000000-0000-0000-0000-000000000005');
select test.ok((select count(*) from public.custody_accounts()) = 1, 'صاحب العهدة يرى عهدته فقط');
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) from public.custody_accounts()) = 0 and (select count(*) from public.custody_transfers) = 0, 'المشرف لا يرى عهد غيره');

-- التسوية
select test.throws($$select public.settle_custody('00000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 250)$$, 'المشرف لا يسوّي');
select test.login('00000000-0000-0000-0000-000000000007');
select test.throws($$select public.settle_custody('00000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 200)$$,
                   'الفرق يحتاج سبباً');
select test.ok(public.settle_custody('00000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 200, 'عجز 50 لفاتورة مفقودة') = 250, 'التسوية تُرجع الرصيد');
select test.ok((select balance = 0 and settled = 250 from public.custody_accounts() where holder_id = '00000000-0000-0000-0000-000000000005'), 'الحساب يُغلق على صفر');
reset role;
insert into public.project_requirements (project_id, phase, title, mode, auto_event, owner_label, sort)
values ('10000000-0000-0000-0000-000000000001', 6, 'العهد مسوّاة', 'auto', 'custody.settled', 'المحاسب', 97);
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000007');
select public.settle_custody('00000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 1700);
select test.ok((select bool_and(done_at is not null) from public.project_requirements
                 where auto_event = 'custody.settled' and project_id = '10000000-0000-0000-0000-000000000001'), 'تسوية آخر عهدة في المشروع تكمل متطلبها');

-- الاسترداد
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.reimburse_invoices(array(select id from public.invoices where vendor = 'البيك'))$$, 'المشرف لا يسجل الاسترداد');
select test.login('00000000-0000-0000-0000-000000000007');
select test.ok(public.reimburse_invoices(array(select id from public.invoices where vendor in ('البيك', 'سوق الخضار'))) = 1, 'يُسترد المدفوع شخصياً والمعتمد فقط');
select test.ok(public.reimburse_invoices(array(select id from public.invoices where vendor = 'البيك')) = 0, 'لا يُسترد مرتين');

-- المناقلات
reset role;
update public.budget_lines set planned = 300 where project_id = '10000000-0000-0000-0000-000000000001' and name = 'الطوارئ';
set role authenticated;
create temp table t_ln as select
  (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and name = 'الجوائز') prize,
  (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and committee = 'food') food,
  (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and name = 'الطوارئ') emerg;
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.request_budget_move('10000000-0000-0000-0000-000000000001', (select prize from t_ln), (select food from t_ln), 60, 'نقص التغذية')$$,
                   'المشرف لا يطلب مناقلة');
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.request_budget_move('10000000-0000-0000-0000-000000000001', (select prize from t_ln), (select food from t_ln), 200, 'نقص التغذية')$$,
                   'لا يُنقل أكثر من المتاح');
create temp table t_m1 as select public.request_budget_move('10000000-0000-0000-0000-000000000001', (select prize from t_ln), (select food from t_ln), 60, 'نقص التغذية') id;
select test.throws($$select public.request_budget_move('10000000-0000-0000-0000-000000000001', (select prize from t_ln), (select food from t_ln), 60, 'مرة ثانية')$$,
                   'المعلّق يُحجز من المتاح');
select test.throws($$select public.decide_budget_move((select id from t_m1), true)$$, 'قائد المشروع لا يعتمد مناقلته');
select test.login('00000000-0000-0000-0000-000000000003');
select test.ok(exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-000000000003' and kind = 'move.new'), 'قائد المرحلة يصله الطلب');
select public.decide_budget_move((select id from t_m1), true);
select test.ok((select planned from public.budget_lines where id = (select prize from t_ln)) = 40
           and (select planned from public.budget_lines where id = (select food from t_ln)) = 560, 'المناقلة تنقل المبلغ بين البندين');
select test.login('00000000-0000-0000-0000-000000000004');
create temp table t_m2 as select public.request_budget_move('10000000-0000-0000-0000-000000000001', (select emerg from t_ln), (select food from t_ln), 100, 'طارئ في اللقاء') id;
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.decide_budget_move((select id from t_m2), true)$$, 'من الطوارئ لا يعتمدها قائد المرحلة');
select test.login('00000000-0000-0000-0000-000000000002');
select test.throws($$select public.decide_budget_move((select id from t_m2), false)$$, 'الرفض يحتاج سبباً');
select public.decide_budget_move((select id from t_m2), true);
select test.ok((select planned from public.budget_lines where id = (select emerg from t_ln)) = 200, 'مدير المشاريع يعتمد مناقلة الطوارئ');
select test.login('00000000-0000-0000-0000-000000000009');
select test.ok((select count(*) from public.budget_moves) = 0, 'ماي اي لا ترى المناقلات');

reset role;
select test.ok((select count(*) from public.audit_log where action like 'custody.%') >= 6, 'كل حركة عهدة في سجل التدقيق');
\o
\o /dev/null
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000007');
select test.ok((select count(*) from public.custody_recipients()) >= 2, 'المحاسب يرى قادة المراحل');
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok((select count(*) from public.custody_recipients()) = 0, 'قائد المشروع لا يرى قائمة قادة المراحل');
select test.ok((select array_agg(user_id) from public.custody_recipients('10000000-0000-0000-0000-000000000001')) @> array['00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000005']::uuid[]
           and not exists (select 1 from public.custody_recipients('10000000-0000-0000-0000-000000000001') where user_id = '00000000-0000-0000-0000-000000000004'), 'فريق المشروع وقائد مرحلته');
reset role;
\o
