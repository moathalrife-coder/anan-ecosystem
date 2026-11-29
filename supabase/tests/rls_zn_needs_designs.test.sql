-- اختبارات الاحتياجات والمستودع وطلبات التصميم.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

set role authenticated;

-- المستودع
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.save_warehouse_item(null, 'بروجكتر', 'جهاز', 'المستودع الرئيسي', 2, null)$$, 'المشرف لا يدير المستودع');
select test.login('00000000-0000-0000-0000-000000000008');
create temp table t_w as select public.save_warehouse_item(null, 'بروجكتر', 'جهاز', 'المستودع الرئيسي', 2, null) id;
select test.throws($$select public.save_warehouse_item(null, ' بروجكتر', 'جهاز', null, 1, null)$$, 'لا يتكرر صنف بنفس الاسم');
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select available = 2 from public.warehouse_stock() where id = (select id from t_w)), 'الداخليون يرون المتوفر');
select test.login('00000000-0000-0000-0000-000000000009');
select test.ok((select count(*) from public.warehouse_stock()) = 0, 'ماي اي لا ترى المستودع');

-- طلب احتياج
select test.login('00000000-0000-0000-0000-000000000006');
create temp table t_n1 as select public.request_need('10000000-0000-0000-0000-000000000001', 'food', null, 2, null, null, null, 'warehouse', (select id from t_w)) id;
select test.ok((select status = 'reserved' and title = 'بروجكتر' from public.needs where id = (select id from t_n1)), 'الحجز من المستودع مباشر عند التوفر');
select test.ok((select available = 0 from public.warehouse_stock() where id = (select id from t_w)), 'المحجوز يختفي عن غيره');
select test.throws($$select public.request_need('10000000-0000-0000-0000-000000000001', 'food', null, 1, null, null, null, 'warehouse', (select id from t_w))$$,
                   'لا يُحجز أكثر من المتوفر');
create temp table t_n2 as select public.request_need('10000000-0000-0000-0000-000000000001', 'food', 'ترامس', 4, null, null, 'للقهوة', 'purchase') id;
select test.ok((select status = 'new' from public.needs where id = (select id from t_n2)), 'طلب الشراء يصل للوجستية جديداً');
select test.throws($$select public.request_need('10000000-0000-0000-0000-000000000001', 'sports', 'كرات', 4, null, null, null, 'purchase')$$,
                   'لا يطلب عضو لجنة باسم لجنة أخرى');
select test.throws($$select public.process_need((select id from t_n2), 'buy')$$, 'عضو التغذية لا يعالج الاحتياجات');

-- المعالجة
select test.login('00000000-0000-0000-0000-000000000004');
select public.process_need((select id from t_n2), 'buy');
select test.throws($$select public.process_need((select id from t_n2), 'bought')$$, 'الشراء يحتاج التكلفة');
select public.process_need((select id from t_n2), 'bought', 120);
select test.ok((select status = 'bought' and cost = 120 from public.needs where id = (select id from t_n2)), 'قائد المشروع يسجل الشراء بتكلفته');
select test.throws($$select public.process_need((select id from t_n2), 'reject', null, 'لا')$$, 'لا يُرفض بعد الشراء');
select test.login('00000000-0000-0000-0000-000000000008');
select public.process_need((select id from t_n1), 'deliver');
select public.process_need((select id from t_n1), 'return');
select test.ok((select available = 2 from public.warehouse_stock() where id = (select id from t_w)), 'ما أُرجع يعود متوفراً');
select test.ok((select count(*) from public.needs) >= 2, 'مسؤول المستودع يرى الاحتياجات');
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.cancel_need((select id from t_n2))$$, 'لا يُلغى بعد الشراء');
select test.ok(exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-000000000006' and kind = 'need.update'), 'الطالب يصله إشعار');

select test.login('00000000-0000-0000-0000-000000000009');
select test.ok((select count(*) from public.needs) = 0, 'ماي اي لا ترى الاحتياجات');

-- جاهزية اللقاء الأول
reset role;
insert into public.meetings (project_id, meeting_date, start_min, end_min) values ('10000000-0000-0000-0000-000000000001', '2027-01-01', 960, 1200);
insert into public.project_requirements (project_id, phase, title, mode, auto_event, owner_label, sort)
values ('10000000-0000-0000-0000-000000000001', 4, 'احتياجات اللقاء الأول محجوزة', 'auto', 'needs.first_meeting_reserved', 'اللوجستية', 99);
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000006');
create temp table t_n3 as select public.request_need('10000000-0000-0000-0000-000000000001', 'food', 'مناديل', 5, null,
  (select id from public.meetings where meeting_date = '2027-01-01'), null, 'purchase') id;
select test.ok((select bool_and(done_at is null) from public.project_requirements where auto_event = 'needs.first_meeting_reserved' and project_id = '10000000-0000-0000-0000-000000000001'), 'متطلب اللقاء الأول ينتظر ما لم يُعالج');
select test.login('00000000-0000-0000-0000-000000000004');
select public.process_need((select id from t_n3), 'lend', null, 'من مدرسة المقر');
select test.ok((select bool_and(done_at is not null) from public.project_requirements where auto_event = 'needs.first_meeting_reserved' and project_id = '10000000-0000-0000-0000-000000000001'), 'معالجة كل احتياجات اللقاء الأول تكمل متطلبه');

-- التصميم
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.request_design('10000000-0000-0000-0000-000000000001', 'food', 'قائمة الطعام', 'بوستر', null, 'A3', null, true, null, null, null, null)$$,
                   'المطبوع يحتاج عدد النسخ');
create temp table t_d as select public.request_design('10000000-0000-0000-0000-000000000001', 'food', 'قائمة الطعام', 'بوستر', null, 'A3', null, true, 5, 'ورق مقوّى', null, 'شعار المشروع') id;
select test.throws($$select public.set_design_status((select id from t_d), 1)$$, 'اللجنة لا تبدأ التصميم بدلاً من ماي اي');
select test.login('00000000-0000-0000-0000-000000000009');
select test.ok(exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-000000000009' and kind = 'design.new'), 'ماي اي يصلها الطلب');
select test.ok((select project_name = 'أشبال عنان 6' from public.design_requests where id = (select id from t_d)), 'ماي اي ترى الطلب واسم مشروعه');
select public.set_design_status((select id from t_d), 1);
select test.throws($$select public.set_design_status((select id from t_d), 2)$$, 'لا نموذج بلا نسخة مرفوعة');
select test.throws($$select public.add_design_file((select id from t_d), 'projects/x/designs/y/a.pdf', 'a.pdf')$$, 'مسار النسخة يتبع الطلب');
select public.add_design_file((select id from t_d), 'projects/10000000-0000-0000-0000-000000000001/designs/' || (select id from t_d) || '/v1.pdf', 'v1.pdf');
select public.set_design_status((select id from t_d), 2);
select test.throws($$select public.set_design_status((select id from t_d), 3)$$, 'ماي اي لا تعتمد نموذجها');
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.set_design_status((select id from t_d), 1)$$, 'الإعادة تحتاج ملاحظات التعديل');
select public.set_design_status((select id from t_d), 1, 'كبّر الشعار');
select test.ok((select count(*) from public.design_events where request_id = (select id from t_d) and kind = 'status') = 3, 'كل تغيير حالة في السجل');
select test.login('00000000-0000-0000-0000-000000000009');
select public.set_design_status((select id from t_d), 2);
select test.login('00000000-0000-0000-0000-000000000005');
select public.set_design_status((select id from t_d), 3);
select test.throws($$select public.cancel_design((select id from t_d))$$, 'لا يُلغى بعد الاعتماد');
select test.login('00000000-0000-0000-0000-000000000009');
select public.set_design_status((select id from t_d), 4);
select public.set_design_status((select id from t_d), 5);
select test.ok((select status = 5 from public.design_requests where id = (select id from t_d)), 'المطبوع ينتهي عند «طُبع»');
select public.add_design_note((select id from t_d), 'سُلّمت النسخ للمقر');
select test.login('00000000-0000-0000-0000-000000000012');
select test.ok((select count(*) from public.design_requests) = 0, 'من خارج المشروع لا يرى طلبات التصميم');
select test.throws($$select public.add_design_note((select id from t_d), 'تعليق')$$, 'من خارج المشروع لا يعلّق');

reset role;
\o
