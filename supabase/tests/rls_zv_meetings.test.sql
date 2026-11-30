-- اختبارات اجتماعات الفريق والمحاضر والقرارات.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

reset role;
update public.projects set status = 'active' where id = '10000000-0000-0000-0000-000000000001';
delete from public.meetings where project_id = '10000000-0000-0000-0000-000000000001';
insert into public.meetings (id, project_id, meeting_date, start_min, end_min)
values ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', current_date - 2, 960, 1320);
delete from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'minutes.all_closed';
insert into public.project_requirements (project_id, phase, title, mode, auto_event, owner_label, sort)
values ('10000000-0000-0000-0000-000000000001', 5, 'محاضر ما بعد اللقاءات مغلقة', 'auto', 'minutes.all_closed', 'قائد المشروع', 93);
set role authenticated;

-- من ينشئ الاجتماعات
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.save_team_meeting(null, '10000000-0000-0000-0000-000000000001', 'اجتماع', 'prep', null, null, now(), 60, false, null, '[]', array['00000000-0000-0000-0000-000000000005'::uuid])$$,
                   'المشرف لا ينشئ اجتماعات');
select test.login('00000000-0000-0000-0000-000000000005');
select test.throws($$select public.save_team_meeting(null, '10000000-0000-0000-0000-000000000001', 'اجتماع تحضيري', 'prep', null, null, now(), 60, false, null, '[]', array['00000000-0000-0000-0000-000000000006'::uuid])$$,
                   'مسؤول اللجنة لا ينشئ اجتماعاً عاماً');
create temp table t_cm as select public.save_team_meeting(null, '10000000-0000-0000-0000-000000000001', 'اجتماع لجنة التغذية', 'committee', 'food', null,
  now() + interval '2 days', 60, false, 'المقر', '["قائمة اللقاء 3"]', array['00000000-0000-0000-0000-000000000006'::uuid]) id;
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) = 1 from public.notifications where kind = 'meeting.invite'), 'المدعو يصله إشعار');

select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.save_team_meeting(null, '10000000-0000-0000-0000-000000000001', 'اجتماع', 'prep', null, null, now(), 60, false, null, '[]', array['00000000-0000-0000-0000-000000000009'::uuid])$$,
                   'المدعوون من فريق المشروع');
select test.throws($$select public.save_team_meeting(null, '10000000-0000-0000-0000-000000000001', 'اجتماع', 'prep', null, null, now(), 60, false, null, '[]', '{}'::uuid[])$$,
                   'الاجتماع يحتاج مدعوين');
create temp table t_rm as select public.save_team_meeting(null, '10000000-0000-0000-0000-000000000001', 'تقييم اللقاء 1', 'review', null,
  '20000000-0000-0000-0000-0000000000a1', now() - interval '1 day', 60, true, 'https://meet.example', '["ما نجح","ما يحتاج تحسيناً"]',
  array['00000000-0000-0000-0000-000000000005'::uuid, '00000000-0000-0000-0000-000000000006'::uuid]) id;

-- القرارات تتحول لمهام
create temp table t_d1 as select public.add_meeting_item((select id from t_rm), 'decision', 'زيادة كمية الماء في الاستراحة',
  '00000000-0000-0000-0000-000000000005', current_date + 3, '[{"type":"image"}]', null, null) id;
select test.ok((select t.assignee_id = '00000000-0000-0000-0000-000000000005' and t.status = 'open' and t.due_on = current_date + 3
                  from public.meeting_items i join public.tasks t on t.id = i.task_id where i.id = (select id from t_d1)),
               'القرار يُنشئ مهمة للمسؤول بموعدها');
select test.throws($$select public.add_meeting_item((select id from t_rm), 'decision', 'قرار بلا مسؤول', null, current_date, null, null, null)$$,
                   'القرار يحتاج مسؤولاً');
create temp table t_r1 as select public.add_meeting_item((select id from t_rm), 'recommendation', 'تذكير أولياء الأمور قبل كل لقاء بيوم', null, null, null, null, 'التواصل مع الأهالي') id;
select test.ok((select task_id is null and category = 'التواصل مع الأهالي' from public.meeting_items where id = (select id from t_r1)),
               'التوصية تُحفظ بتصنيفها بلا مهمة');
select public.decision_action((select id from t_d1), 'postpone', current_date + 7, null);
select test.ok((select t.due_on = current_date + 7 from public.meeting_items i join public.tasks t on t.id = i.task_id where i.id = (select id from t_d1)),
               'تأجيل القرار يغيّر موعد المهمة');

-- إغلاق المحضر
select test.throws($$select public.close_minutes((select id from t_rm), 'ملخص', '{"00000000-0000-0000-0000-000000000005":"present"}')$$,
                   'الإغلاق يحتاج حضور كل المدعوين');
select test.throws($$select public.close_minutes((select id from t_cm), 'ملخص', '{}')$$, 'لا يُغلق محضر اجتماع لم ينعقد');
select public.close_minutes((select id from t_rm), 'سار اللقاء جيداً',
  '{"00000000-0000-0000-0000-000000000005":"present","00000000-0000-0000-0000-000000000006":"excused"}');
select test.ok((select status = 'closed' from public.team_meetings where id = (select id from t_rm)), 'المحضر يُغلق');
select test.ok((select done_at is not null from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'minutes.all_closed'),
               'إغلاق محاضر كل اللقاءات يكمل متطلب المرحلة');
select test.throws($$select public.add_meeting_item((select id from t_rm), 'recommendation', 'بعد الإغلاق', null, null, null, null, null)$$,
                   'لا إضافة على محضر مغلق');
select test.affects_none($$update public.team_meetings set status = 'scheduled'$$, 'لا تعديل مباشر على الاجتماعات');

select test.login('00000000-0000-0000-0000-000000000005');
select test.throws($$select public.reopen_minutes((select id from t_rm), 'سهو')$$, 'مسؤول اللجنة لا يعيد فتح المحضر');
select test.throws($$select public.decision_action((select id from t_d1), 'done', null, null)$$, 'متابعة قرار الاجتماع العام لقيادته');
select test.login('00000000-0000-0000-0000-000000000004');
select public.reopen_minutes((select id from t_rm), 'نسينا قراراً');
select test.ok((select status = 'scheduled' from public.team_meetings where id = (select id from t_rm)), 'قائد المشروع يعيد فتح المحضر بسبب');
select public.decision_action((select id from t_d1), 'done', null, null);
select test.ok((select t.status = 'done' from public.meeting_items i join public.tasks t on t.id = i.task_id where i.id = (select id from t_d1)),
               'تم التنفيذ يغلق المهمة');

-- الإلغاء
select test.login('00000000-0000-0000-0000-000000000005');
select test.throws($$select public.cancel_team_meeting((select id from t_cm), '')$$, 'الإلغاء يحتاج سبباً');
select public.cancel_team_meeting((select id from t_cm), 'تعارض مع موعد آخر');
select test.ok((select status = 'cancelled' from public.team_meetings where id = (select id from t_cm)), 'مسؤول اللجنة يلغي اجتماع لجنته');

select test.login('00000000-0000-0000-0000-000000000007');
select test.ok((select count(*) = 2 from public.team_meetings), 'المحاسب يرى اجتماعات المشاريع ضمن نطاقه');
select test.login('00000000-0000-0000-0000-000000000009');
select test.ok((select count(*) = 0 from public.team_meetings), 'ماي اي لا ترى اجتماعات الفريق');

-- تنظيف
reset role;
delete from public.tasks where id in (select task_id from public.meeting_items);
delete from public.team_meetings where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.meetings where id = '20000000-0000-0000-0000-0000000000a1';
delete from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and sort = 93;
delete from public.notifications where kind like 'meeting.%';
set role authenticated;
