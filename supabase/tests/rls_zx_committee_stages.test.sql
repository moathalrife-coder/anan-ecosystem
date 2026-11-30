-- اختبارات مراحل اللجنة ومهام اللقاءات المتولدة.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

-- تجهيز: فريق معتمد بلجنتي التغذية واللوجستية، ومسؤول التغذية 05، واللوجستية بلا مسؤول (تذهب لقائد المشروع 04)
reset role;
create temp table t_prev as select team_status, active_committees, status, starts_on from public.projects where id = '10000000-0000-0000-0000-000000000001';
grant select on t_prev to public;
delete from public.meetings where project_id = '10000000-0000-0000-0000-000000000001';
update public.projects set status = 'active', active_committees = array['food', 'logistics']::public.committee[], team_status = 'approved', starts_on = current_date + 9
 where id = '10000000-0000-0000-0000-000000000001';
insert into public.meetings (id, project_id, meeting_date, start_min, end_min)
values ('20000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', current_date + 10, 960, 1320),
       ('20000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-000000000001', current_date - 3, 960, 1320);

select test.ok((select count(*) = (select count(*) from public.committee_task_templates where committee in ('food', 'logistics') and active and per_meeting)
                  from public.tasks where meeting_id = '20000000-0000-0000-0000-0000000000f1'),
               'لقاء جديد يولّد مهام اللجان المفعّلة من قوالبها');
select private.project_committee_tasks('10000000-0000-0000-0000-000000000001');
select test.ok((select count(*) = (select count(*) from public.committee_task_templates where committee in ('food', 'logistics') and active and not per_meeting)
                  and bool_and(stage = 'prep' and due_on = current_date + 9 - 3)
                  from public.tasks where project_id = '10000000-0000-0000-0000-000000000001' and template_id is not null and meeting_id is null
                   and committee in ('food', 'logistics')),
               'إعداد المشروع مرة واحدة قبل بدايته بأيامه');
update public.projects set starts_on = current_date + 11 where id = '10000000-0000-0000-0000-000000000001';
select test.ok((select bool_and(due_on = current_date + 8) from public.tasks
                 where project_id = '10000000-0000-0000-0000-000000000001' and template_id is not null and meeting_id is null),
               'تغيير بداية المشروع ينقل مواعيد مهام الإعداد');
select test.ok((select bool_and(assignee_id = '00000000-0000-0000-0000-000000000005') from public.tasks
                 where meeting_id = '20000000-0000-0000-0000-0000000000f1' and committee = 'food'),
               'مهام اللجنة لمسؤولها');
select test.ok((select bool_and(assignee_id = '00000000-0000-0000-0000-000000000004') from public.tasks
                 where meeting_id = '20000000-0000-0000-0000-0000000000f1' and committee = 'logistics'),
               'لجنة بلا مسؤول: مهامها لقائد المشروع');
select test.ok((select due_on = current_date + 9 from public.tasks t join public.committee_task_templates tt on tt.id = t.template_id
                 where t.meeting_id = '20000000-0000-0000-0000-0000000000f1' and tt.title = 'تأكيد طلب الوجبة مع المطعم'),
               'مهمة الإعداد المتكررة موعدها قبل اللقاء بأيامها');
select test.ok((select count(*) = 0 from public.tasks where meeting_id = '20000000-0000-0000-0000-0000000000f2'),
               'لا مهام للقاء مضى');
select test.ok((select count(distinct stage) = 3 from public.tasks where meeting_id = '20000000-0000-0000-0000-0000000000f1'),
               'المهام موزعة على الإعداد والتنفيذ والإغلاق');

-- تغيّر الموعد
update public.meetings set meeting_date = current_date + 12 where id = '20000000-0000-0000-0000-0000000000f1';
select test.ok((select bool_and(due_on <= current_date + 12) and bool_or(due_on = current_date + 12)
                  and bool_and(title like '%' || private.meeting_tag(current_date + 12))
                  from public.tasks where meeting_id = '20000000-0000-0000-0000-0000000000f1'),
               'تغيير موعد اللقاء ينقل مواعيد مهامه وعناوينها');

-- أيام متتالية: إعداد السلسلة كلها قبل أولها بيوم
insert into public.meetings (id, project_id, meeting_date, start_min, end_min)
values ('20000000-0000-0000-0000-0000000000f3', '10000000-0000-0000-0000-000000000001', current_date + 20, 960, 1320),
       ('20000000-0000-0000-0000-0000000000f4', '10000000-0000-0000-0000-000000000001', current_date + 21, 960, 1320);
select test.ok((select bool_and(due_on = current_date + 19) from public.tasks
                 where meeting_id in ('20000000-0000-0000-0000-0000000000f3', '20000000-0000-0000-0000-0000000000f4') and stage = 'prep'),
               'اللقاءات المتتالية: إعدادها كله قبل أولها');
delete from public.meetings where id = '20000000-0000-0000-0000-0000000000f3';
select test.ok((select bool_and(due_on = current_date + 20) from public.tasks
                 where meeting_id = '20000000-0000-0000-0000-0000000000f4' and stage = 'prep' and status = 'open'),
               'حذف لقاء من السلسلة يعيد حساب مواعيد الإعداد');

-- بند خطة معتمد مربوط باللقاء
insert into public.committee_plan_parts (project_id, committee, part, status)
values ('10000000-0000-0000-0000-000000000001', 'food', 'meals', 'submitted')
on conflict (project_id, committee, part) do update set status = 'submitted';
insert into public.committee_plan_items (id, project_id, committee, part, meeting_id, title)
values ('60000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'food', 'meals', '20000000-0000-0000-0000-0000000000f1', 'مندي دجاج');
update public.committee_plan_parts set status = 'approved'
 where project_id = '10000000-0000-0000-0000-000000000001' and committee = 'food' and part = 'meals';
select test.ok((select stage = 'execution' and title like 'تقديم الوجبة: مندي دجاج%' from public.tasks
                 where plan_item_id = '60000000-0000-0000-0000-0000000000a1'),
               'اعتماد الخطة يولّد مهمة تنفيذ من بندها المربوط باللقاء');
select private.project_committee_tasks('10000000-0000-0000-0000-000000000001');
select test.ok((select count(*) = 1 from public.tasks where plan_item_id = '60000000-0000-0000-0000-0000000000a1'),
               'التوليد لا يكرر المهام');
set role authenticated;

-- تطبيق القوالب من الإعدادات
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.apply_committee_templates()$$, 'المشرف لا يطبق القوالب');
select test.affects_none($$update public.committee_task_templates set title = 'تغيير'$$, 'المشرف لا يعدّل القوالب');
select test.login('00000000-0000-0000-0000-000000000002');
insert into public.committee_task_templates (committee, stage, title) values ('food', 'closing', 'كتابة ملاحظات المطعم');
select test.ok((select public.apply_committee_templates() >= 1), 'مدير المشاريع يضيف قالباً ويطبقه على المشاريع القائمة');

-- حذف اللقاء يلغي مهامه المفتوحة
select test.login('00000000-0000-0000-0000-000000000004');
select public.delete_meeting('20000000-0000-0000-0000-0000000000f1');
reset role;
select test.ok((select count(*) = 0 from public.tasks where plan_item_id = '60000000-0000-0000-0000-0000000000a1' and status = 'open'),
               'حذف اللقاء يلغي مهامه المفتوحة');

-- تنظيف
delete from public.tasks where project_id = '10000000-0000-0000-0000-000000000001' and (template_id is not null or plan_item_id is not null or stage in ('prep', 'execution', 'closing'));
delete from public.committee_plan_items where id = '60000000-0000-0000-0000-0000000000a1';
delete from public.committee_plan_parts where project_id = '10000000-0000-0000-0000-000000000001' and committee = 'food' and part = 'meals';
delete from public.committee_task_templates where title = 'كتابة ملاحظات المطعم';
delete from public.meetings where project_id = '10000000-0000-0000-0000-000000000001';
update public.projects p set team_status = t.team_status, active_committees = t.active_committees, status = t.status, starts_on = t.starts_on
  from t_prev t where p.id = '10000000-0000-0000-0000-000000000001';
set role authenticated;
