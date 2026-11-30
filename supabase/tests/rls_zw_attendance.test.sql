-- اختبارات الحضور وشاشة المشرف وإنهاء اللقاء وملاحظات المشاركين.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

-- تجهيز: مشروع قائم، ولقاء أمس ولقاء بعد أسبوع، ومجموعتان (مشرف الأولى 12 من الرياضية)، وثلاثة مشاركين
reset role;
create temp table t_phase as select current_phase from public.projects where id = '10000000-0000-0000-0000-000000000001';
grant select on t_phase to public;
update public.projects set status = 'active', current_phase = 5 where id = '10000000-0000-0000-0000-000000000001';
delete from public.meetings where project_id = '10000000-0000-0000-0000-000000000001';
insert into public.team_members (project_id, user_id, committee) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000012', 'sports')
on conflict do nothing;
insert into public.meetings (id, project_id, meeting_date, start_min, end_min) values
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001', current_date - 1, 960, 1320),
  ('20000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000001', current_date + 7, 960, 1320);
insert into public.project_groups (id, project_id, name, supervisor_id, sort) values
  ('30000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', 'المجموعة 1', '00000000-0000-0000-0000-000000000012', 1),
  ('30000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-000000000001', 'المجموعة 2', null, 2);
insert into public.participants (id, project_id, name, guardian_phone, pay, group_id) values
  ('40000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-000000000001', 'سعد', '0500000011', 'paid', '30000000-0000-0000-0000-0000000000c1'),
  ('40000000-0000-0000-0000-0000000000d2', '10000000-0000-0000-0000-000000000001', 'خالد', '0500000012', 'paid', '30000000-0000-0000-0000-0000000000c1'),
  ('40000000-0000-0000-0000-0000000000d3', '10000000-0000-0000-0000-000000000001', 'فهد', '0500000013', 'paid', '30000000-0000-0000-0000-0000000000c2');
delete from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'meetings.all_done';
insert into public.project_requirements (project_id, phase, title, mode, auto_event, owner_label, sort)
values ('10000000-0000-0000-0000-000000000001', 5, 'كل اللقاءات منفذة', 'auto', 'meetings.all_done', 'قائد المشروع', 94);
insert into public.tasks (id, project_id, title, assignee_id, action_key, outputs, source)
values ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 'تسجيل حضور المجموعة 1',
        '00000000-0000-0000-0000-000000000012', 'attendance.record', '[{"type":"action"}]', 'system');
select test.ok((select phase = 5 from public.tasks where id = '50000000-0000-0000-0000-0000000000e1'), 'المهمة تُختم بمرحلة المشروع (التنفيذ)');
set role authenticated;

-- مشرف المجموعة يسجل حضور مجموعته فقط
select test.login('00000000-0000-0000-0000-000000000012');
select test.ok((select count(*) = 2 from public.participants where project_id = '10000000-0000-0000-0000-000000000001'),
               'المشرف يرى مشاركي مجموعته فقط');
select public.mark_attendance('20000000-0000-0000-0000-0000000000b1',
  '{"40000000-0000-0000-0000-0000000000d1":"present","40000000-0000-0000-0000-0000000000d2":"late"}');
select test.ok((select count(*) = 2 from public.attendance where meeting_id = '20000000-0000-0000-0000-0000000000b1'),
               'المشرف يسجل حضور مجموعته');
select test.ok((select status = 'done' from public.tasks where id = '50000000-0000-0000-0000-0000000000e1'),
               'تسجيل الحضور يكمل مهمة «تسجيل الحضور» للمشرف');
select test.throws($$select public.mark_attendance('20000000-0000-0000-0000-0000000000b1', '{"40000000-0000-0000-0000-0000000000d3":"present"}')$$,
                   'المشرف لا يسجل حضور مجموعة غيره');
select test.throws($$select public.mark_attendance('20000000-0000-0000-0000-0000000000b2', '{"40000000-0000-0000-0000-0000000000d1":"present"}')$$,
                   'لا حضور للقاء لم يأتِ يومه');
select test.throws($$select public.mark_attendance('20000000-0000-0000-0000-0000000000b1', '{"40000000-0000-0000-0000-0000000000d1":"sleeping"}')$$,
                   'حالة الحضور من القائمة فقط');
select public.mark_attendance('20000000-0000-0000-0000-0000000000b1', '{"40000000-0000-0000-0000-0000000000d2":"absent"}');
select test.ok((select state = 'absent' from public.attendance where participant_id = '40000000-0000-0000-0000-0000000000d2'),
               'تعديل الحالة يحدّث التسجيل');
select test.throws($$select public.finish_meeting('20000000-0000-0000-0000-0000000000b1')$$, 'المشرف لا ينهي اللقاء');
select test.affects_none($$update public.attendance set state = 'present'$$, 'لا تعديل مباشر على الحضور');

-- الملاحظات
create temp table t_n1 as select public.add_participant_note('40000000-0000-0000-0000-0000000000d1', '20000000-0000-0000-0000-0000000000b1', 'متميز في الفعالية') id;
select test.throws($$select public.add_participant_note('40000000-0000-0000-0000-0000000000d3', null, 'ملاحظة')$$,
                   'المشرف لا يكتب ملاحظة على مشارك من مجموعة غيره');
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) = 0 from public.participant_notes), 'عضو التغذية لا يرى ملاحظات المشاركين');
select test.ok((select count(*) = 2 from public.attendance), 'عضو التغذية يرى الحضور (يرى المشاركين كلهم)');
select test.throws($$select public.mark_attendance('20000000-0000-0000-0000-0000000000b1', '{"40000000-0000-0000-0000-0000000000d3":"present"}')$$,
                   'عضو اللجنة لا يسجل الحضور');
select test.login('00000000-0000-0000-0000-000000000009');
select test.ok((select count(*) = 0 from public.attendance), 'ماي اي لا ترى الحضور');

-- قائد المشروع يكمل وينهي
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok((select count(*) = 1 from public.participant_notes), 'قائد المشروع يرى الملاحظات');
select test.throws($$select public.finish_meeting('20000000-0000-0000-0000-0000000000b1')$$, 'لا ينتهي اللقاء وفيه مشارك بلا تسجيل');
select public.mark_attendance('20000000-0000-0000-0000-0000000000b1', '{"40000000-0000-0000-0000-0000000000d3":"present"}');
select public.finish_meeting('20000000-0000-0000-0000-0000000000b1');
select test.ok((select held_at is not null from public.meetings where id = '20000000-0000-0000-0000-0000000000b1'), 'قائد المشروع ينهي اللقاء');
select test.ok((select done_at is null from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'meetings.all_done'),
               'المتطلب لا يكتمل ولقاء باقٍ');
select test.login('00000000-0000-0000-0000-000000000012');
select test.throws($$select public.mark_attendance('20000000-0000-0000-0000-0000000000b1', '{"40000000-0000-0000-0000-0000000000d1":"absent"}')$$,
                   'بعد إنهاء اللقاء لا يعدّل المشرف');
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.delete_meeting('20000000-0000-0000-0000-0000000000b1')$$, 'لا يُحذف لقاء سُجل فيه حضور');
select public.delete_meeting('20000000-0000-0000-0000-0000000000b2');
select test.ok((select count(*) = 1 from public.meetings where project_id = '10000000-0000-0000-0000-000000000001'), 'اللقاء بلا حضور يُحذف');
select public.reopen_meeting('20000000-0000-0000-0000-0000000000b1', 'تصحيح غياب');
select public.finish_meeting('20000000-0000-0000-0000-0000000000b1');
select test.ok((select done_at is not null from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'meetings.all_done'),
               'إنهاء كل اللقاءات يكمل متطلب «كل اللقاءات منفذة»');

-- تنظيف
reset role;
select test.ok((select count(*) >= 2 from public.audit_log where action = 'meeting.finish'), 'إنهاء اللقاء في سجل التدقيق');
delete from public.attendance where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.participant_notes where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.tasks where id = '50000000-0000-0000-0000-0000000000e1';
update public.meetings set held_at = null where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.meetings where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.participants where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.project_groups where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and sort = 94;
delete from public.team_members where user_id = '00000000-0000-0000-0000-000000000012';
update public.projects set current_phase = (select current_phase from t_phase) where id = '10000000-0000-0000-0000-000000000001';
set role authenticated;
