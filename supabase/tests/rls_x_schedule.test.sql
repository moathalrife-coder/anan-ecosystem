-- اختبارات المرحلة 4 (أ): الجدول وبرنامج اللقاء وإرساله.
-- المشروع 10000000-…01: قائده 04، وفي فريقه 05 و06 و40 (من اختبارات الفريق).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

set role authenticated;

select test.login('00000000-0000-0000-0000-000000000004');
select test.ok((select start_min = 960 from public.project_schedules where project_id = '10000000-0000-0000-0000-000000000001'),
               'لكل مشروع إعدادات جدول افتراضية');

-- المشرف يرى ولا يعدّل
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) from public.project_schedules where project_id = '10000000-0000-0000-0000-000000000001') = 1, 'عضو الفريق يرى الجدول');
select test.throws($$select public.save_meeting('10000000-0000-0000-0000-000000000001', null, '2027-01-21', 960, 1320, 60, 30, null)$$,
                   'المشرف لا يضيف لقاءً');
select test.throws($$insert into public.meetings (project_id, meeting_date, start_min, end_min) values ('10000000-0000-0000-0000-000000000001', '2027-01-21', 960, 1320)$$,
                   'اللقاءات لا تُكتب مباشرة');
select test.throws($$select public.save_program('10000000-0000-0000-0000-000000000001', null, '[]')$$, 'المشرف لا يعدّل البرنامج');

select test.login('00000000-0000-0000-0000-000000000009');
select test.ok(not exists (select 1 from public.meetings), 'ماي اي لا ترى لقاءات المشاريع');

-- قائد المشروع يبني الجدول
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.send_schedule('10000000-0000-0000-0000-000000000001', '{members}')$$, 'لا يُرسل جدول بلا لقاءات');
select public.save_schedule_defaults('10000000-0000-0000-0000-000000000001', 960, 1200, 60, 30, 'مدرسة المقر');
select test.ok((select end_min = 1200 and base_place = 'مدرسة المقر' from public.project_schedules where project_id = '10000000-0000-0000-0000-000000000001'),
               'قائد المشروع يضبط وقت القالب ومقر اللقاءات');
select test.throws($$select public.save_schedule_defaults('10000000-0000-0000-0000-000000000001', 1200, 960, 0, 0, null)$$, 'النهاية قبل البداية مرفوضة');
select test.throws($$select public.save_schedule_defaults('10000000-0000-0000-0000-000000000001', 960, 1200, 20, 0, null)$$, 'وقت الإعداد من القيم المسموحة فقط');

select test.throws($$select public.save_program('10000000-0000-0000-0000-000000000001', null, '[{"title":"دورة","duration_min":200}]')$$,
                   'الفقرة لا تتجاوز ثلاث ساعات');
select test.throws($$select public.save_program('10000000-0000-0000-0000-000000000001', null, '[{"title":"دورة","duration_min":20}]')$$,
                   'مدة الفقرة بخطوات ربع ساعة');
select test.throws($$select public.save_program('10000000-0000-0000-0000-000000000001', null,
  '[{"title":"دورة","duration_min":180},{"title":"عشاء","duration_min":75}]')$$, 'مجموع الفقرات لا يتجاوز وقت اللقاء');
select public.save_program('10000000-0000-0000-0000-000000000001', null,
  '[{"title":"استقبال","duration_min":15},{"title":"الدورة","duration_min":60,"committee":"development"},{"title":"العشاء","duration_min":45,"committee":"food"}]');
select test.ok((select count(*) from public.program_segments where project_id = '10000000-0000-0000-0000-000000000001' and meeting_id is null) = 3,
               'قائد المشروع يحفظ برنامج القالب العام');

select public.save_meeting('10000000-0000-0000-0000-000000000001', null, '2027-01-21', 960, 1200, 60, 30, null);
select public.save_meeting('10000000-0000-0000-0000-000000000001', null, '2027-01-28', 960, 1080, 60, 30, 'استراحة الفعالية', true);
select test.ok((select count(*) from public.meetings where project_id = '10000000-0000-0000-0000-000000000001') = 2, 'قائد المشروع يضيف لقاءات');
select test.ok(exists (select 1 from public.tasks where project_id = '10000000-0000-0000-0000-000000000001' and title like 'فحص موقع لقاء%'
                        and assignee_id = '00000000-0000-0000-0000-000000000004'),
               'المكان الجديد يُنشئ مهمة فحص (لقائد المشروع إن لم يكن للوجستية مسؤول)');

-- لقاء 28 يناير مدته ساعتان والقالب ساعتان: مقبول. نقصّره فيصبح متجاوزاً
select public.save_meeting('10000000-0000-0000-0000-000000000001',
  (select id from public.meetings where meeting_date = '2027-01-28'), '2027-01-28', 960, 1050, 60, 30, 'استراحة الفعالية');
select test.ok(private.program_length('10000000-0000-0000-0000-000000000001', (select id from public.meetings where meeting_date = '2027-01-28')) = 120,
               'اللقاء بلا برنامج خاص يتبع القالب');
select test.throws($$select public.send_schedule('10000000-0000-0000-0000-000000000001', '{members}')$$, 'لا يُرسل جدول فيه لقاء برنامجه أطول من وقته');
select test.throws($$select public.save_program('10000000-0000-0000-0000-000000000001', (select id from public.meetings where meeting_date = '2027-01-28'),
  '[{"title":"استقبال","duration_min":15},{"title":"الدورة","duration_min":90}]')$$, 'برنامج اللقاء الخاص لا يتجاوز وقته');
select public.save_program('10000000-0000-0000-0000-000000000001', (select id from public.meetings where meeting_date = '2027-01-28'),
  '[{"title":"استقبال","duration_min":15},{"title":"زيارة","duration_min":75}]');
select test.ok((select own_program from public.meetings where meeting_date = '2027-01-28'), 'اللقاء يصبح ببرنامج خاص');

-- الإرسال
select test.throws($$select public.send_schedule('10000000-0000-0000-0000-000000000001', '{everyone}')$$, 'جهة الإرسال من القائمة فقط');
select test.ok(public.send_schedule('10000000-0000-0000-0000-000000000001', '{members,stage_leader}', 'خططوا عليه') = 1, 'قائد المشروع يرسل النسخة الأولى');
select test.ok((select done_at is not null from public.project_requirements
                 where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'schedule.sent'), 'متطلب «الجدول مُرسل» يكتمل')
 where exists (select 1 from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'schedule.sent');

select public.reset_program((select id from public.meetings where meeting_date = '2027-01-28'));
select test.ok((select changed_since_sent from public.project_schedules where project_id = '10000000-0000-0000-0000-000000000001'),
               'أي تعديل بعد الإرسال يُعلَّم كتحديث لم يُرسل');
select test.ok(not (select own_program from public.meetings where meeting_date = '2027-01-28'), 'الرجوع للقالب العام يحذف البرنامج الخاص');

select test.login('00000000-0000-0000-0000-000000000006');
select test.ok(exists (select 1 from public.notifications where kind = 'schedule.sent'), 'عضو الفريق يصله الجدول');
select test.throws($$select public.delete_meeting((select id from public.meetings where meeting_date = '2027-01-21'))$$, 'المشرف لا يحذف لقاءً');

select test.login('00000000-0000-0000-0000-000000000004');
select public.delete_meeting((select id from public.meetings where meeting_date = '2027-01-28'));
select test.ok((select count(*) from public.meetings where project_id = '10000000-0000-0000-0000-000000000001') = 1, 'قائد المشروع يحذف لقاءً');

reset role;
\o
