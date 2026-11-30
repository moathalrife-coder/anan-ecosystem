-- اختبارات الملف التسويقي والمستندات.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

-- تجهيز: المشروع قائم وفيه لقاء، وبيانات التواصل في الإعدادات، ومتطلب «الملف التسويقي مكتمل»
reset role;
update public.projects set status = 'active', target_count = 30 where id = '10000000-0000-0000-0000-000000000001';
create temp table t_org as select contact_phone from public.organization;
update public.organization set contact_phone = '0500000000';
insert into public.meetings (project_id, meeting_date, start_min, end_min)
select '10000000-0000-0000-0000-000000000001', '2027-01-07', 960, 1320
 where not exists (select 1 from public.meetings where project_id = '10000000-0000-0000-0000-000000000001');
delete from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'marketing.complete';
insert into public.project_requirements (project_id, phase, title, mode, auto_event, owner_label, sort)
values ('10000000-0000-0000-0000-000000000001', 3, 'الملف التسويقي مكتمل', 'auto', 'marketing.complete', 'قائد المشروع', 92);
grant select on t_org to authenticated;
set role authenticated;

-- من يكمل الملف
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.save_marketing('10000000-0000-0000-0000-000000000001', 'name', '{"tagline":"عبارة"}')$$,
                   'المشرف لا يعدّل الملف التسويقي');
select test.login('00000000-0000-0000-0000-000000000007');
select test.throws($$select public.save_marketing('10000000-0000-0000-0000-000000000001', 'name', '{"tagline":"عبارة"}')$$,
                   'المحاسب يرى ولا يعدّل');

select test.login('00000000-0000-0000-0000-000000000004');
create temp table t_s1 as select public.save_marketing('10000000-0000-0000-0000-000000000001', 'name', '{"tagline":"صيف يصنع القادة"}') r;
select test.ok((select not (r->'missing') ? 'name' and (r->'missing') ? 'reg' and not (r->'missing') ? 'dates' and not (r->'missing') ? 'contact' from t_s1),
               'الناقص يُحسب من العناصر (اللقاءات والتواصل تُسحب تلقائياً)');
select test.throws($$select public.save_marketing('10000000-0000-0000-0000-000000000001', 'reg', '{"price":"450","old_price":"400","reg_from":"2026-12-01","reg_to":"2026-12-20"}')$$,
                   'السعر قبل الخصم أعلى منه بعده');
select test.throws($$select public.save_marketing('10000000-0000-0000-0000-000000000001', 'reg', '{"price":"450","reg_from":"2026-12-20","reg_to":"2026-12-01"}')$$,
                   'نهاية التسجيل بعد بدايته');
select test.throws($$select public.save_marketing('10000000-0000-0000-0000-000000000001', 'team', '[{"user_id":"00000000-0000-0000-0000-000000000009","bio":"x","photo":"projects/10000000-0000-0000-0000-000000000001/marketing/a.jpg"}]')$$,
                   'الطاقم من فريق المشروع فقط');
select test.throws($$select public.save_marketing('10000000-0000-0000-0000-000000000001', 'guests', '{"has":true,"list":[{"name":"ضيف","bio":"نبذة","photo":"projects/10000000-0000-0000-0000-000000000002/marketing/a.jpg"}]}')$$,
                   'صور الملف من مجلد المشروع نفسه');
select public.save_marketing('10000000-0000-0000-0000-000000000001', 'goals', '["يتعلم ابنك القيادة", "  "]');
select test.ok((select jsonb_array_length(goals) = 1 from public.marketing_files where project_id = '10000000-0000-0000-0000-000000000001'),
               'السطور الفارغة لا تُحفظ');
select public.save_marketing('10000000-0000-0000-0000-000000000001', 'acts', '["الدورة التطويرية","المسابقات"]');
select public.save_marketing('10000000-0000-0000-0000-000000000001', 'reg', '{"price":"450","old_price":"550","discount_until":"2026-12-10","reg_from":"2026-12-01","reg_to":"2026-12-20"}');
select public.save_marketing('10000000-0000-0000-0000-000000000001', 'guests', '{"has":true,"list":[{"name":"ضيف","bio":"نبذة"}]}');
select public.save_marketing('10000000-0000-0000-0000-000000000001', 'team', '[
  {"user_id":"00000000-0000-0000-0000-000000000004","role":"قائد المشروع","bio":"نبذة","photo":"projects/10000000-0000-0000-0000-000000000001/marketing/a.jpg"},
  {"user_id":"00000000-0000-0000-0000-000000000003","role":"قائد المرحلة","bio":"نبذة","photo":"projects/10000000-0000-0000-0000-000000000001/marketing/b.jpg"}]');
create temp table t_s2 as select public.marketing_status('10000000-0000-0000-0000-000000000001') r;
select test.ok((select r->'missing' = '["guests"]'::jsonb from t_s2), 'الضيف بلا صورة يُبقي الملف ناقصاً');
select test.ok((select done_at is null from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'marketing.complete'),
               'المتطلب لا يكتمل والملف ناقص');
select test.throws($$select public.set_marketing_output('10000000-0000-0000-0000-000000000001', 'designer', 'بيانات')$$, 'لا إخراج والملف ناقص');

select public.save_marketing('10000000-0000-0000-0000-000000000001', 'guests', '{"has":false,"list":[{"name":"ضيف"}]}');
select test.ok((select completed_at is not null and guests = '[]'::jsonb from public.marketing_files where project_id = '10000000-0000-0000-0000-000000000001'),
               'اكتمال الملف يُسجَّل');
select test.ok((select done_at is not null from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'marketing.complete'),
               'اكتمال الملف يكمل متطلب مرحلة التسجيل');

-- الإخراج
create temp table t_req as select public.set_marketing_output('10000000-0000-0000-0000-000000000001', 'both', 'بيانات الملف كاملة') id;
select test.ok((select committee = 'media' and details = 'بيانات الملف كاملة' from public.design_requests where id = (select id from t_req)),
               'الإرسال لماي اي ينشئ طلب تصميم بالبيانات');
select test.ok((select public.set_marketing_output('10000000-0000-0000-0000-000000000001', 'designer', 'بيانات محدثة') = (select id from t_req)),
               'إعادة الإرسال تحدّث نفس الطلب');
select test.login('00000000-0000-0000-0000-000000000009');
select test.ok((select count(*) >= 1 from public.notifications where kind = 'design.new'), 'الطلب يصل لماي اي');
select test.ok((select count(*) = 0 from public.marketing_files), 'ماي اي لا ترى الملف إلا عبر طلب التصميم');
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) = 1 from public.marketing_files), 'فريق المشروع يرى الملف التسويقي');
select test.affects_none($$update public.marketing_files set tagline = 'x'$$, 'لا تعديل مباشر على الملف');

-- المستندات ومستويات الرؤية
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.add_document('10000000-0000-0000-0000-000000000001', 'contracts', 'عقد', 'docs/10000000-0000-0000-0000-000000000001/a.pdf', 'a.pdf', 10, 'team', null)$$,
                   'المشرف لا يرفع مستندات');
select test.login('00000000-0000-0000-0000-000000000005');
create temp table t_d0 as select public.add_document('10000000-0000-0000-0000-000000000001', 'quotes', 'عرض سعر الحافلة', 'docs/10000000-0000-0000-0000-000000000001/q.pdf', 'q.pdf', 10, 'leadership', null) id;
select test.throws($$select public.add_document('10000000-0000-0000-0000-000000000001', 'contracts', 'عقد', 'docs/10000000-0000-0000-0000-000000000001/x.pdf', 'x.pdf', 10, 'leaders', null)$$,
                   'مسؤول اللجنة لا يختار رؤية أعلى من صلاحيته');
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.add_document('10000000-0000-0000-0000-000000000001', 'contracts', 'عقد', 'docs/10000000-0000-0000-0000-000000000002/a.pdf', 'a.pdf', 10, 'team', null)$$,
                   'مسار الملف من مجلد المشروع نفسه');
create temp table t_d1 as select public.add_document('10000000-0000-0000-0000-000000000001', 'contracts', 'عقد استئجار المدرسة', 'docs/10000000-0000-0000-0000-000000000001/c1.pdf', 'c1.pdf', 10, 'leaders', '2027-06-01') id;
create temp table t_d2 as select public.add_document('10000000-0000-0000-0000-000000000001', 'letters', 'خطاب موافقة المدرسة', 'docs/10000000-0000-0000-0000-000000000001/l1.pdf', 'l1.pdf', 10, 'team', null) id;
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) = 1 from public.project_documents), 'المشرف يرى مستندات «كل الفريق» فقط');
select test.login('00000000-0000-0000-0000-000000000005');
select test.ok((select count(*) = 2 from public.project_documents), 'مسؤول اللجنة يرى مستندات القيادة');
select test.throws($$select public.update_document((select id from t_d2), 'letters', 'خطاب', 'team', null)$$, 'لا يعدّل مستند غيره');
select test.login('00000000-0000-0000-0000-000000000003');
select test.ok((select count(*) = 3 from public.project_documents), 'قائد المرحلة يرى كل المستندات');
select test.login('00000000-0000-0000-0000-000000000004');
create temp table t_d3 as select public.replace_document((select id from t_d1), 'docs/10000000-0000-0000-0000-000000000001/c2.pdf', 'c2.pdf', 12, '2028-06-01') id;
select test.ok((select superseded from public.project_documents where id = (select id from t_d1))
           and (select previous_id = (select id from t_d1) and visibility = 'leaders' from public.project_documents where id = (select id from t_d3)),
               'الاستبدال يحفظ النسخة السابقة');
select test.throws($$select public.replace_document((select id from t_d1), 'docs/10000000-0000-0000-0000-000000000001/c3.pdf', 'c3.pdf', 12, null)$$,
                   'لا تُستبدل نسخة سابقة');
select test.throws($$select public.remove_document((select id from t_d3), '')$$, 'الحذف يحتاج سبباً');
select public.remove_document((select id from t_d3), 'رُفع بالخطأ');
select test.ok((select count(*) = 0 from public.project_documents where name = 'عقد استئجار المدرسة'), 'الحذف يخفي المستند ونسخه');
select test.affects_none($$update public.project_documents set visibility = 'team'$$, 'لا تعديل مباشر على المستندات');
select test.login('00000000-0000-0000-0000-000000000002');
select test.ok((select count(*) >= 1 from public.audit_log where action = 'document.remove'), 'حذف المستند في سجل التدقيق');

-- تنظيف
reset role;
delete from public.project_documents where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.design_requests where id = (select id from t_req);
delete from public.marketing_files where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and sort = 92;
update public.organization set contact_phone = (select contact_phone from t_org);
set role authenticated;
