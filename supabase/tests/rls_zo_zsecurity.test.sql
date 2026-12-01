-- اختبارات دفعة الأمان v0.37.0 (بعد المراجعة الشاملة):
-- القرار بحساب غيرك باسمك، وفواتير مدير المشاريع للمحاسب، وسرية التقييمات، وفصل الأسماء بين القسمين،
-- وصور الفواتير، والصلاحيات الإضافية داخل القسم.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

-- ---------------------------------------------------------------- بيانات
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000013', 'girls.sup@anan.test');
insert into public.profiles (id, full_name, email) values ('00000000-0000-0000-0000-000000000013', 'مشرفة البنات', 'girls.sup@anan.test');
insert into public.user_roles (user_id, role, section) values ('00000000-0000-0000-0000-000000000013', 'supervisor', 'girls');
insert into public.supervisor_profiles (user_id, rating, notes, committees, stage_pref) values
  ('00000000-0000-0000-0000-000000000006', 'ب', 'ملاحظة سرية', '{food}', 'primary'),
  ('00000000-0000-0000-0000-000000000012', 'أ', null, '{media}', 'secondary')
on conflict (user_id) do update set rating = excluded.rating, notes = excluded.notes,
  committees = excluded.committees, stage_pref = excluded.stage_pref;
-- عضو فريق من لجنة أخرى (ليس من التغذية)
insert into public.team_members (project_id, user_id, committee) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000012', 'media');
create temp table s_l as select
  (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and committee = 'food') food,
  (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and name = 'الجوائز') prize;
grant select on s_l to authenticated;
-- نوسّع بندي التغذية والجوائز لتتسع فواتير الاختبار
update public.budget_lines set planned = planned + 1000 where id in ((select food from s_l), (select prize from s_l));
update public.project_budgets set cap = cap + 2000 where project_id = '10000000-0000-0000-0000-000000000001';

set role authenticated;

-- ---------------------------------------------------------------- فواتير مدير المشاريع للمحاسب
select test.login('00000000-0000-0000-0000-000000000002');
create temp table s_pm as select public.submit_invoice(null, (select prize from s_l), 'دروع المدير', 40, 0, 'non_tax', null, 'personal', null, '2027-01-01',
  'projects/10000000-0000-0000-0000-000000000001/invoices/pm1.jpg', 'pm1.jpg', null) id;
select test.throws($$select public.decide_invoice((select id from s_pm), 'approve')$$, 'مدير المشاريع لا يعتمد فاتورته');
select test.ok(public.approve_invoices(array[(select id from s_pm)]) = 0, 'الاعتماد الجماعي يتخطى فاتورة مدير المشاريع');
select test.login('00000000-0000-0000-0000-000000000007');
select public.decide_invoice((select id from s_pm), 'approve');
select test.ok((select status = 'approved' and decided_by = '00000000-0000-0000-0000-000000000007' from public.invoices where id = (select id from s_pm)),
               'المحاسب يعتمد فاتورة مدير المشاريع');
reset role;
create temp table s_acc as
  with x as (insert into public.invoices (project_id, project_name, line_id, committee, vendor, subtotal, vat, kind, pay_method, payer_id, file_path, file_name, created_by)
             select l.project_id, 'مشروع', l.id, l.committee, 'مكتبة', 10, 0, 'non_tax', 'personal', '00000000-0000-0000-0000-000000000007',
                    'projects/10000000-0000-0000-0000-000000000001/invoices/acc.jpg', 'acc.jpg', '00000000-0000-0000-0000-000000000007'
               from public.budget_lines l where l.id = (select prize from s_l) returning id)
  select id from x;
grant select on s_acc to authenticated;
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000007');
select public.decide_invoice((select id from s_acc), 'approve');
select test.ok((select status = 'approved' from public.invoices where id = (select id from s_acc)), 'المحاسب يعتمد فاتورته');

-- ---------------------------------------------------------------- الدخول بحساب شخص آخر
select test.login('00000000-0000-0000-0000-000000000006');
create temp table s_sup as select public.submit_invoice(null, (select food from s_l), 'خضار', 15, 0, 'non_tax', null, 'personal', null, '2027-01-01',
  'projects/10000000-0000-0000-0000-000000000001/invoices/sup.jpg', 'sup.jpg', null) id;
select test.login('00000000-0000-0000-0000-000000000002');
create temp table s_pm2 as select public.submit_invoice(null, (select prize from s_l), 'شهادات', 20, 0, 'non_tax', null, 'personal', null, '2027-01-01',
  'projects/10000000-0000-0000-0000-000000000001/invoices/pm2.jpg', 'pm2.jpg', null) id;
select public.start_impersonation('00000000-0000-0000-0000-000000000007', 'مراجعة طابور المحاسب');
select public.decide_invoice((select id from s_sup), 'approve');
select test.ok((select decided_by = '00000000-0000-0000-0000-000000000002' from public.invoices where id = (select id from s_sup)),
               'القرار بحساب غيرك يُسجَّل باسم مدير المشاريع');
select test.throws($$select public.decide_invoice((select id from s_pm2), 'approve')$$,
                   'لا يعتمد مدير المشاريع فاتورته وهو داخل بحساب المحاسب');
select test.ok(public.approve_invoices(array[(select id from s_pm2)]) = 0, 'ولا بالاعتماد الجماعي');
select public.end_impersonation();
select test.ok(exists (select 1 from public.audit_log where action = 'invoice.approve' and entity_id = (select id::text from s_sup)
                         and actor_id = '00000000-0000-0000-0000-000000000002' and on_behalf_of = '00000000-0000-0000-0000-000000000007'),
               'التدقيق يحفظ الفاعل وصاحب الحساب');

-- ---------------------------------------------------------------- سرية التقييمات
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) from public.supervisor_profiles) = 0, 'المشرف لا يقرأ التقييمات ولا تقييمه');
select test.ok((select bool_and(rating is null and notes is null) from public.supervisor_directory(null)), 'الدليل يخفي التقييم والملاحظات عن المشرف');
select test.throws($$insert into public.eval_access (grantee_id, scope) values ('00000000-0000-0000-0000-000000000006', 'all')$$, 'المشرف لا يمنح نفسه الرؤية');
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok((select count(*) from public.supervisor_profiles) = 0, 'قائد المشروع لا يرى التقييمات بلا منح');
select test.login('00000000-0000-0000-0000-000000000001');
select test.ok((select rating = 'ب' and notes = 'ملاحظة سرية' from public.supervisor_profiles where user_id = '00000000-0000-0000-0000-000000000006'), 'الإدارة العليا ترى التقييم والملاحظات');
select test.throws($$insert into public.eval_access (grantee_id, scope) values ('00000000-0000-0000-0000-000000000004', 'all')$$, 'الإدارة العليا لا تمنح');
select test.login('00000000-0000-0000-0000-000000000002');
insert into public.eval_access (grantee_id, scope, person_id) values ('00000000-0000-0000-0000-000000000004', 'person', '00000000-0000-0000-0000-000000000006');
insert into public.eval_access (grantee_id, scope, committee) values ('00000000-0000-0000-0000-000000000005', 'committee', 'media');
insert into public.eval_access (grantee_id, scope, stage_level) values ('00000000-0000-0000-0000-000000000003', 'stage', 'secondary');
insert into public.eval_access (grantee_id, scope, section) values ('00000000-0000-0000-0000-000000000010', 'section', 'boys');
select test.ok(exists (select 1 from public.audit_log where action = 'eval_access.give'), 'منح الرؤية يُسجَّل في التدقيق');
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok((select array_agg(user_id::text order by user_id) from public.supervisor_profiles) = array['00000000-0000-0000-0000-000000000006'], 'نطاق الأشخاص: يرى من حُدد فقط');
select test.ok((select rating from public.supervisor_directory(null) where user_id = '00000000-0000-0000-0000-000000000006') = 'ب', 'والدليل يعرض له التقييم');
select test.login('00000000-0000-0000-0000-000000000005');
select test.ok((select array_agg(user_id::text) from public.supervisor_profiles) = array['00000000-0000-0000-0000-000000000012'], 'نطاق اللجنة');
select test.login('00000000-0000-0000-0000-000000000003');
select test.ok((select array_agg(user_id::text) from public.supervisor_profiles) = array['00000000-0000-0000-0000-000000000012'], 'نطاق المرحلة');
select test.login('00000000-0000-0000-0000-000000000010');
select test.ok((select count(*) from public.supervisor_profiles) = 0, 'منح قسم البنين لقائدة في قسم البنات لا يتجاوز الفصل');
select test.login('00000000-0000-0000-0000-000000000002');
delete from public.eval_access where grantee_id = '00000000-0000-0000-0000-000000000004';
select test.ok(exists (select 1 from public.audit_log where action = 'eval_access.revoke'), 'سحب الرؤية يُسجَّل');
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok((select count(*) from public.supervisor_profiles) = 0, 'بعد السحب لا يرى');

-- ---------------------------------------------------------------- فصل الأسماء والجوالات
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok(not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-000000000013'), 'مشرف البنين لا يرى اسم مشرفة البنات');
select test.ok(exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-000000000005'), 'ويرى زملاءه في قسمه');
select test.ok(exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-000000000002'), 'ويرى من دوره على القسمين');
select test.login('00000000-0000-0000-0000-000000000013');
select test.ok(not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-000000000006'), 'مشرفة البنات لا ترى اسم مشرف البنين');
select test.ok(not exists (select 1 from public.supervisor_directory(null) where user_id = '00000000-0000-0000-0000-000000000006'), 'ولا تراه في الدليل');
select test.login('00000000-0000-0000-0000-000000000007');
select test.ok((select count(*) from public.profiles where id in ('00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000013')) = 2,
               'المحاسب (القسمان) يرى الكل');

-- ---------------------------------------------------------------- صور الفواتير
reset role;
insert into storage.objects (bucket_id, name) values
  ('project-files', 'projects/10000000-0000-0000-0000-000000000001/invoices/sup.jpg'),
  ('project-files', 'projects/10000000-0000-0000-0000-000000000001/invoices/orphan.jpg');
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000012');
select test.ok((select count(*) from storage.objects where name like 'projects/10000000-0000-0000-0000-000000000001/invoices/%') = 0,
               'عضو لجنة أخرى لا يفتح صور فواتير التغذية');
select test.login('00000000-0000-0000-0000-000000000005');
select test.ok(exists (select 1 from storage.objects where name = 'projects/10000000-0000-0000-0000-000000000001/invoices/sup.jpg'), 'عضو اللجنة يفتح فاتورة لجنته');
select test.ok(not exists (select 1 from storage.objects where name like '%/invoices/orphan.jpg'), 'ملف بلا فاتورة لا يُقرأ');
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(exists (select 1 from storage.objects where name like '%/invoices/sup.jpg'), 'قائد المشروع يفتحها');
select test.login('00000000-0000-0000-0000-000000000007');
select test.ok(exists (select 1 from storage.objects where name like '%/invoices/sup.jpg'), 'والمحاسب');
-- صفوف الفواتير مثل صورها، والمجاميع صحيحة للجميع
select test.login('00000000-0000-0000-0000-000000000012');
select test.ok(not exists (select 1 from public.invoices where vendor = 'خضار'), 'عضو لجنة أخرى لا يرى فاتورة التغذية (المحل والمبلغ)');
select test.ok((select spent >= 15 from public.budget_line_totals('10000000-0000-0000-0000-000000000001') where line_id = (select food from s_l)),
               'لكن مجموع بند التغذية يصله صحيحاً');
select test.login('00000000-0000-0000-0000-000000000005');
select test.ok(exists (select 1 from public.invoices where vendor = 'خضار'), 'عضو اللجنة يرى فاتورة لجنته');
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(exists (select 1 from public.invoices where vendor = 'خضار'), 'قائد المشروع يرى كل الفواتير');
select test.login('00000000-0000-0000-0000-000000000010');
select test.ok((select count(*) = 0 from public.budget_line_totals('10000000-0000-0000-0000-000000000001')), 'من لا يرى المشروع لا تصله المجاميع');
select test.login('00000000-0000-0000-0000-000000000005');
insert into storage.objects (bucket_id, name) values ('project-files', 'projects/10000000-0000-0000-0000-000000000001/invoices/new-upload.jpg');
select test.ok(true, 'عضو اللجنة يرفع صورة فاتورة على مشروعه');
select test.login('00000000-0000-0000-0000-000000000010');
select test.throws($$insert into storage.objects (bucket_id, name) values ('project-files', 'projects/10000000-0000-0000-0000-000000000001/invoices/x.jpg')$$,
                   'من لا يصرف من المشروع لا يرفع له فاتورة');

-- ---------------------------------------------------------------- الصلاحيات الإضافية داخل القسم
select test.login('00000000-0000-0000-0000-000000000002');
insert into public.user_grants (user_id, grant_key) values
  ('00000000-0000-0000-0000-000000000013', 'health_all_projects'),
  ('00000000-0000-0000-0000-000000000013', 'approve_invoices');
select test.login('00000000-0000-0000-0000-000000000013');
select test.ok(not private.can_view_health('10000000-0000-0000-0000-000000000001', null), 'منح الملف الصحي لا يتجاوز قسم صاحبه');
select test.ok(not private.can_approve_invoices('boys'), 'منح اعتماد الفواتير لا يتجاوز قسم صاحبه');
select test.ok(private.can_approve_invoices('girls'), 'ويسري في قسمه');
select test.login('00000000-0000-0000-0000-000000000002');
delete from public.user_grants where user_id = '00000000-0000-0000-0000-000000000013';

-- ---------------------------------------------------------------- تنظيف ما يؤثر على الاختبارات التالية
reset role;
delete from public.team_members where user_id = '00000000-0000-0000-0000-000000000012';
delete from public.eval_access;
delete from public.invoices where vendor in ('دروع المدير', 'مكتبة', 'خضار', 'شهادات');
update public.budget_lines set planned = planned - 1000
 where id in ((select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and committee = 'food'),
              (select id from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001' and name = 'الجوائز'));
update public.project_budgets set cap = cap - 2000 where project_id = '10000000-0000-0000-0000-000000000001';
