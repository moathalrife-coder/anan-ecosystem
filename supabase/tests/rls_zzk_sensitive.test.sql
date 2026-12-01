-- البيانات الحساسة للمشرفين: مشفّرة، يعبّئها صاحبها، يراها الإدارة ومن مُنح، وكل فتح يُسجَّل
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null
reset role;
delete from public.user_grants where grant_key = 'supervisor_sensitive_data';

-- صاحبها يعبّئها
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000006');
select public.save_sensitive('1012345678', 'SA03 8000 0000 6080 1016 7519', 'a1234567', '1995-04-10');
select test.ok((select iban = 'SA0380000000608010167519' and national_id = '1012345678' and passport = 'A1234567'
                  from public.sensitive_of('00000000-0000-0000-0000-000000000006')),
               'المشرف يحفظ بياناته ويقرؤها (الآيبان بلا مسافات والجواز بحروف كبيرة)');
select test.throws($$select public.save_sensitive('3012345678', null, null, null)$$, 'رقم هوية غير صحيح يُرفض');
select test.throws($$select public.save_sensitive(null, 'SA0380000000608010167518', null, null)$$, 'آيبان بخانة تحقق خاطئة يُرفض');
select test.throws($$select public.save_sensitive(null, null, null, current_date)$$, 'تاريخ ميلاد غير منطقي يُرفض');
select test.throws($$select * from public.supervisor_sensitive$$, 'لا قراءة مباشرة للجدول');
reset role;
select test.ok((select position(convert_to('SA0380000000608010167519', 'UTF8') in data) = 0
               and position(convert_to('1012345678', 'UTF8') in data) = 0
                 from public.supervisor_sensitive where user_id = '00000000-0000-0000-0000-000000000006'),
               'القيم محفوظة مشفّرة لا نصاً ظاهراً');
select test.ok(not exists (select 1 from public.audit_log where action = 'sensitive.view'), 'قراءة صاحبها لبياناته لا تُسجَّل فتحاً');
select test.ok(exists (select 1 from public.audit_log where action = 'sensitive.update'
                        and payload -> 'fields' ? 'iban' and payload::text not like '%SA03%'),
               'التعديل يُسجَّل بأسماء الحقول دون قيمها');

-- من لا يحق له
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000005');
select test.throws($$select * from public.sensitive_of('00000000-0000-0000-0000-000000000006')$$, 'مسؤول اللجنة لا يرى بيانات مشرف');
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select * from public.sensitive_of('00000000-0000-0000-0000-000000000006')$$, 'قائد المشروع لا يرى');
select test.login('00000000-0000-0000-0000-000000000007');
select test.throws($$select * from public.sensitive_of('00000000-0000-0000-0000-000000000006')$$, 'المحاسب بلا منح لا يرى');
select test.ok(not exists (select 1 from public.sensitive_status()), 'ولا يرى من عبّأ بياناته');

-- مدير المشاريع والإدارة العليا يرون، ويُسجَّل الفتح باسمهم
select test.login('00000000-0000-0000-0000-000000000002');
select test.ok((select iban = 'SA0380000000608010167519' from public.sensitive_of('00000000-0000-0000-0000-000000000006')),
               'مدير المشاريع يرى البيانات');
select test.ok((select filled = 4 from public.sensitive_status() where user_id = '00000000-0000-0000-0000-000000000006'),
               'ويرى اكتمالها (4 حقول)');
select public.save_sensitive('1000000001', null, null, null);
select test.ok((select national_id = '1012345678' from public.sensitive_of('00000000-0000-0000-0000-000000000006')),
               'الحفظ يخص صاحب الحساب فقط: بيانات المشرف لم تتغير');
select test.login('00000000-0000-0000-0000-000000000001');
select test.ok(exists (select 1 from public.sensitive_of('00000000-0000-0000-0000-000000000006')), 'الإدارة العليا ترى');
reset role;
select test.ok((select count(*) = 3 from public.audit_log where action = 'sensitive.view'
                 and entity_id = '00000000-0000-0000-0000-000000000006'
                 and actor_id in ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002')),
               'كل فتح سُجّل باسم من فتح');

-- المنح: المحاسب يرى، وقائدة مرحلة البنات لا ترى قسم البنين ولو مُنحت
insert into public.user_grants (user_id, grant_key) values
  ('00000000-0000-0000-0000-000000000007', 'supervisor_sensitive_data'),
  ('00000000-0000-0000-0000-000000000010', 'supervisor_sensitive_data');
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000007');
select test.ok((select iban is not null from public.sensitive_of('00000000-0000-0000-0000-000000000006')), 'المحاسب بالمنح يرى الآيبان');
select test.login('00000000-0000-0000-0000-000000000010');
select test.throws($$select * from public.sensitive_of('00000000-0000-0000-0000-000000000006')$$, 'المنح لا يتجاوز القسم');

-- الدخول بحساب آخر لا يعدّل بيانات صاحب الحساب
reset role;
insert into public.impersonation_sessions (id, actor_id, target_id, reason)
values ('7a000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000006', 'تجربة البيانات الحساسة');
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000002');
select test.throws($$select public.save_sensitive('1000000001', null, null, null)$$, 'لا تعديل وأنت داخل بحساب غيرك');
reset role;
update public.impersonation_sessions set ended_at = now() where id = '7a000000-0000-0000-0000-0000000000a1';

-- صور الوثائق
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.add_sensitive_doc('national_id', 'people/00000000-0000-0000-0000-000000000005/x.jpg', 'x')$$,
                   'لا يضيف وثيقة في مجلد غيره');
insert into storage.objects (bucket_id, name) values ('project-files', 'people/00000000-0000-0000-0000-000000000006/id.jpg');
select public.add_sensitive_doc('national_id', 'people/00000000-0000-0000-0000-000000000006/id.jpg', 'هوية.jpg');
select test.ok((select jsonb_array_length(docs) = 1 from public.sensitive_of('00000000-0000-0000-0000-000000000006')), 'الوثيقة أضيفت');
select test.login('00000000-0000-0000-0000-000000000005');
select test.throws($$insert into storage.objects (bucket_id, name) values ('project-files', 'people/00000000-0000-0000-0000-000000000006/y.jpg')$$,
                   'لا يرفع في مجلد غيره');
select test.ok(not exists (select 1 from storage.objects where name like 'people/%'), 'ولا يرى صور وثائق غيره');
select test.login('00000000-0000-0000-0000-000000000002');
select test.ok(exists (select 1 from storage.objects where name = 'people/00000000-0000-0000-0000-000000000006/id.jpg'), 'مدير المشاريع يفتح الصورة');
select test.affects_none($$delete from storage.objects where name like 'people/%'$$, 'ولا يحذفها');
select test.login('00000000-0000-0000-0000-000000000006');
select public.remove_sensitive_doc('people/00000000-0000-0000-0000-000000000006/id.jpg');
select test.ok((select jsonb_array_length(docs) = 0 from public.sensitive_of('00000000-0000-0000-0000-000000000006')), 'صاحبها يحذف وثيقته');
delete from storage.objects where name = 'people/00000000-0000-0000-0000-000000000006/id.jpg';
select test.ok(not exists (select 1 from storage.objects where name like 'people/%'), 'ويحذف ملفها');

set role anon;
select test.throws($$select * from public.sensitive_of('00000000-0000-0000-0000-000000000006')$$, 'الزائر ممنوع');

-- تنظيف
reset role;
delete from public.user_grants where grant_key = 'supervisor_sensitive_data';
delete from public.supervisor_sensitive;
\o
