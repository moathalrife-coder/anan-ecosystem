-- اختبارات المرحلة 3: دليل المشرفين، والفريق واعتماده، ومحرك المهام.
-- تعتمد على مستخدمي rls_foundation ومستخدم 40 (مشرف بنين) من rls_v_proposals.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

set role authenticated;

-- ---------------------------------------------------------------- الدليل
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) from public.supervisor_directory('10000000-0000-0000-0000-000000000001')) >= 3, 'المشرف يرى دليل المشرفين');
select test.ok(not exists (select 1 from public.supervisor_directory('10000000-0000-0000-0000-000000000001') where user_id = '00000000-0000-0000-0000-000000000007'),
               'المحاسب ليس في دليل المشرفين');
select test.throws($$insert into public.supervisor_profiles (user_id, rating) values ('00000000-0000-0000-0000-000000000006', 'أ')$$,
                   'المشرف لا يعدّل ملفات الدليل');
select test.login('00000000-0000-0000-0000-000000000009');
select test.throws($$select * from public.supervisor_directory(null)$$, 'ماي اي لا ترى دليل المشرفين');
select test.login('00000000-0000-0000-0000-000000000002');
insert into public.supervisor_profiles (user_id, stage_pref, committees, rating) values
  ('00000000-0000-0000-0000-000000000006', 'primary', '{food}', 'ب');
select test.ok((select rating = 'ب' from public.supervisor_directory('10000000-0000-0000-0000-000000000001') where user_id = '00000000-0000-0000-0000-000000000006'),
               'مدير المشاريع يعدّل تقييم المشرف ولجانه المفضلة');

-- ---------------------------------------------------------------- اختيار الفريق
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.save_team('10000000-0000-0000-0000-000000000001', '{food}', '[]')$$, 'المشرف لا يختار الفريق');

select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$update public.projects set team_status = 'approved' where id = '10000000-0000-0000-0000-000000000001'$$, 'قائد المشروع لا يعتمد الفريق بالتعديل المباشر');
select test.throws($$update public.projects set current_phase = 5 where id = '10000000-0000-0000-0000-000000000001'$$, 'قائد المشروع لا يغيّر المرحلة بالتعديل المباشر');
select test.throws($$insert into public.team_members (project_id, user_id, committee) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000040', 'media')$$,
                   'الفريق لا يُكتب مباشرة من قائد المشروع');
select public.create_task('10000000-0000-0000-0000-000000000001', 'اختيار الفريق', null, null, '00000000-0000-0000-0000-000000000004', null, '[{"type":"action"}]', 'team.submit', false);

select test.throws($$select public.save_team('10000000-0000-0000-0000-000000000001', '{food,media}', '[
  {"user_id":"00000000-0000-0000-0000-000000000005","committee":"food","is_head":true},
  {"user_id":"00000000-0000-0000-0000-000000000006","committee":"food","is_head":true}]')$$, 'لكل لجنة مسؤول واحد');
select test.throws($$select public.save_team('10000000-0000-0000-0000-000000000001', '{food}', '[{"user_id":"00000000-0000-0000-0000-000000000010","committee":"food"}]')$$,
                   'لا يُختار من ليس مشرفاً في القسم');
select test.throws($$select public.save_team('10000000-0000-0000-0000-000000000001', '{food}', '[{"user_id":"00000000-0000-0000-0000-000000000040","committee":"media"}]')$$,
                   'لا عضو في لجنة غير مفعّلة');
select public.save_team('10000000-0000-0000-0000-000000000001', '{food,media}', '[
  {"user_id":"00000000-0000-0000-0000-000000000005","committee":"food","is_head":true},
  {"user_id":"00000000-0000-0000-0000-000000000006","committee":"food"},
  {"user_id":"00000000-0000-0000-0000-000000000040","committee":"media"}]');
select test.ok((select count(*) from public.team_members where project_id = '10000000-0000-0000-0000-000000000001') = 3, 'قائد المشروع يحفظ تشكيل الفريق');
select test.throws($$select public.submit_team('10000000-0000-0000-0000-000000000001', null)$$, 'لا يُرفع فريق فيه لجنة بلا مسؤول');
select public.save_team('10000000-0000-0000-0000-000000000001', '{food,media}', '[
  {"user_id":"00000000-0000-0000-0000-000000000005","committee":"food","is_head":true},
  {"user_id":"00000000-0000-0000-0000-000000000006","committee":"food"},
  {"user_id":"00000000-0000-0000-0000-000000000040","committee":"media","is_head":true}]');
select test.ok(public.submit_team('10000000-0000-0000-0000-000000000001', 'الفريق جاهز') = 'stage_review', 'فريق قائد المشروع يذهب لقائد المرحلة');
select test.ok((select status = 'done' from public.tasks where project_id = '10000000-0000-0000-0000-000000000001' and action_key = 'team.submit'),
               'مهمة «اختيار الفريق» تُغلق تلقائياً برفع الفريق');
select test.throws($$select public.save_team('10000000-0000-0000-0000-000000000001', '{food}', '[]')$$, 'لا يُعدّل الفريق وهو بانتظار الاعتماد');
select test.throws($$select public.decide_team('10000000-0000-0000-0000-000000000001', true, null)$$, 'قائد المشروع لا يعتمد فريقه');

select test.login('00000000-0000-0000-0000-000000000010');
select test.throws($$select public.decide_team('10000000-0000-0000-0000-000000000001', true, null)$$, 'قائد مرحلة البنات لا يعتمد فريق البنين');
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.decide_team('10000000-0000-0000-0000-000000000001', false, '')$$, 'إعادة الفريق تتطلب سبباً');
select test.ok(public.decide_team('10000000-0000-0000-0000-000000000001', true, null) = 'pm_review', 'قائد المرحلة يعتمد ثم يصل لمدير المشاريع');
select test.throws($$select public.decide_team('10000000-0000-0000-0000-000000000001', true, null)$$, 'قائد المرحلة لا يعتمد خطوة مدير المشاريع');
select test.login('00000000-0000-0000-0000-000000000002');
select test.ok(public.decide_team('10000000-0000-0000-0000-000000000001', true, 'على بركة الله') = 'approved', 'مدير المشاريع يعتمد الفريق نهائياً');
select test.ok((select count(*) from public.tasks where project_id = '10000000-0000-0000-0000-000000000001' and action_key = 'committee.plan') = 2,
               'لكل مسؤول لجنة مهمة «رفع خطة اللجنة» بعد الاعتماد');
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok(exists (select 1 from public.notifications where kind = 'team.assigned'), 'المشرف يصله إشعار التكليف');
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.save_team('10000000-0000-0000-0000-000000000001', '{food}', '[]')$$, 'بعد الاعتماد التعديل لمدير المشاريع فقط');

-- ---------------------------------------------------------------- المهام
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.create_task('10000000-0000-0000-0000-000000000001', 'مهمة من مشرف', null, 'food', '00000000-0000-0000-0000-000000000006', null, '[{"type":"text"}]', null, false)$$,
                   'المشرف لا يضيف مهاماً');
select test.login('00000000-0000-0000-0000-000000000005');
select test.throws($$select public.create_task('10000000-0000-0000-0000-000000000001', 'مهمة إعلامية', null, 'media', '00000000-0000-0000-0000-000000000040', null, '[{"type":"text"}]', null, false)$$,
                   'مسؤول لجنة التغذية لا يضيف مهاماً للإعلامية');
select test.throws($$select public.create_task('10000000-0000-0000-0000-000000000001', 'مهمة بلا مخرج صحيح', null, 'food', '00000000-0000-0000-0000-000000000006', null, '[{"type":"check"},{"type":"text"}]', null, false)$$,
                   '«تأكيد فقط» لا يُجمع مع غيره');
select test.throws($$select public.create_task('10000000-0000-0000-0000-000000000001', 'مهمة للمحاسب', null, 'food', '00000000-0000-0000-0000-000000000007', null, '[{"type":"text"}]', null, false)$$,
                   'لا تُسند مهمة لمن ليس في الفريق');
select public.create_task('10000000-0000-0000-0000-000000000001', 'قائمة مشتريات اللقاء 2', null, 'food', '00000000-0000-0000-0000-000000000006', current_date + 2,
                          '[{"type":"text","note":"القائمة"},{"type":"link"}]', null, true);
select public.create_task('10000000-0000-0000-0000-000000000001', 'تأكيد حجز المطعم', null, 'food', '00000000-0000-0000-0000-000000000006', current_date, '[{"type":"check"}]', null, false);
select public.create_task('10000000-0000-0000-0000-000000000001', 'صور تجهيز المطبخ', null, 'food', '00000000-0000-0000-0000-000000000006', null, '[{"type":"image"}]', null, false);
select test.ok((select reviewer_id = '00000000-0000-0000-0000-000000000004' from public.tasks where title = 'قائمة مشتريات اللقاء 2'),
               'المراجع الافتراضي قائد المشروع');

select test.login('00000000-0000-0000-0000-000000000040');
select test.throws($$select public.deliver_task((select id from public.tasks where title = 'قائمة مشتريات اللقاء 2'), '[{"type":"text","value":"قائمة"}]')$$,
                   'لا يسلّم إلا صاحب المهمة');
select test.throws($$insert into public.tasks (project_id, title, assignee_id, outputs) values ('10000000-0000-0000-0000-000000000001', 'مباشرة', '00000000-0000-0000-0000-000000000040', '[{"type":"text"}]')$$,
                   'المهام لا تُكتب مباشرة');

select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.deliver_task((select id from public.tasks where title = 'قائمة مشتريات اللقاء 2'), '[{"type":"text","value":"خبز وماء"}]')$$,
                   'لا تسليم ناقص المخرجات');
select test.throws($$select public.deliver_task((select id from public.tasks where title = 'قائمة مشتريات اللقاء 2'), '[{"type":"text","value":"خبز وماء"},{"type":"link","value":"ليس رابطاً"}]')$$,
                   'الرابط يجب أن يكون صحيحاً');
select test.ok(public.deliver_task((select id from public.tasks where title = 'قائمة مشتريات اللقاء 2'),
                                   '[{"type":"text","value":"خبز وماء"},{"type":"link","value":"https://docs.example.com/list"}]') = 'review',
               'التسليم يذهب للمراجعة');
select test.throws($$select public.review_task((select id from public.tasks where title = 'قائمة مشتريات اللقاء 2'), true, null)$$,
                   'صاحب المهمة لا يراجع نفسه');
select test.throws($$select public.deliver_task((select id from public.tasks where title = 'رفع خطة اللجنة' and committee = 'food'), '[]')$$,
                   'مهمة الإجراء لا تُسلَّم يدوياً');
select test.throws($$select public.deliver_task((select id from public.tasks where title = 'تأكيد حجز المطعم'), '[{"type":"check"}]')$$,
                   '«تأكيد فقط» يحتاج التأكيد صراحة');
select test.ok(public.deliver_task((select id from public.tasks where title = 'تأكيد حجز المطعم'), '[{"type":"check","value":"confirmed"}]') = 'done',
               'مهمة التأكيد تُغلق بالتأكيد ويُسجل من أكّد');
select test.throws($$select public.deliver_task((select id from public.tasks where title = 'صور تجهيز المطبخ'), '[{"type":"image","paths":["projects/x/other.jpg"]}]')$$,
                   'الملف يجب أن يكون في مجلد المهمة');

select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.review_task((select id from public.tasks where title = 'قائمة مشتريات اللقاء 2'), false, '')$$, 'الإعادة تتطلب ملاحظة');
select test.ok(public.review_task((select id from public.tasks where title = 'قائمة مشتريات اللقاء 2'), false, 'أضف الكميات') = 'returned',
               'المراجع يعيد المخرج بملاحظة');
select test.login('00000000-0000-0000-0000-000000000006');
select public.deliver_task((select id from public.tasks where title = 'قائمة مشتريات اللقاء 2'),
                           '[{"type":"text","value":"خبز 10، ماء 40"},{"type":"link","value":"https://docs.example.com/list"}]');
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(public.review_task((select id from public.tasks where title = 'قائمة مشتريات اللقاء 2'), true, null) = 'done', 'المراجع يقبل المخرج');
select test.ok((select count(*) from public.task_deliveries d join public.tasks t on t.id = d.task_id where t.title = 'قائمة مشتريات اللقاء 2') = 2,
               'كل تسليم محفوظ بمراجعته');

select test.login('00000000-0000-0000-0000-000000000010');
select test.ok((select count(*) from public.tasks) = 0, 'قائد مرحلة البنات لا يرى مهام البنين');

-- ---------------------------------------------------------------- ملفات التسليم
select test.login('00000000-0000-0000-0000-000000000006');
insert into storage.objects (bucket_id, name)
select 'project-files', 'projects/' || '10000000-0000-0000-0000-000000000001' || '/tasks/' || id || '/kitchen.jpg' from public.tasks where title = 'صور تجهيز المطبخ';
select test.ok((select count(*) from storage.objects where name like '%/kitchen.jpg') = 1, 'صاحب المهمة يرفع ملف التسليم في مجلدها');
select test.throws($$insert into storage.objects (bucket_id, name) select 'project-files', 'projects/' || '10000000-0000-0000-0000-000000000001' || '/tasks/' || id || '/x.jpg' from public.tasks where title = 'قائمة مشتريات اللقاء 2'$$,
                   'لا رفع لمهمة مغلقة');
select test.ok(public.deliver_task((select id from public.tasks where title = 'صور تجهيز المطبخ'),
                                   json_build_array(json_build_object('type', 'image', 'paths',
                                     json_build_array((select 'projects/' || '10000000-0000-0000-0000-000000000001' || '/tasks/' || id || '/kitchen.jpg' from public.tasks where title = 'صور تجهيز المطبخ'))))::jsonb) = 'done',
               'تسليم الصور يُغلق المهمة');
select test.login('00000000-0000-0000-0000-000000000040');
select test.throws($$insert into storage.objects (bucket_id, name) select 'project-files', 'projects/' || '10000000-0000-0000-0000-000000000001' || '/tasks/' || id || '/y.jpg' from public.tasks where title = 'رفع خطة اللجنة' and committee = 'food'$$,
                   'لا رفع في مهمة غيرك');
reset role;
\o
