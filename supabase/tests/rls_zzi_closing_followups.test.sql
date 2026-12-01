-- متابعات جولة التجربة 2: التقييم بلا أهداف في البطاقة، وإشعار المستودع بالحجز
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null
reset role;

insert into public.projects (id, section, stage_level, name, status, current_phase, leader_id, stage_leader_id, goals)
values ('10000000-0000-0000-0000-0000000000f2', 'boys', 'primary', 'مشروع بلا أهداف', 'active', 6,
        '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000003', null);
insert into public.feedback_responses (project_id, section, who, scores)
values ('10000000-0000-0000-0000-0000000000f2', 'boys', 'participant', array[5, 5, 5]::smallint[]);

set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select public.complete_evaluation('10000000-0000-0000-0000-0000000000f2');
select test.ok((select status = 'complete' from public.project_evaluations where project_id = '10000000-0000-0000-0000-0000000000f2'),
               'يكتمل التقييم إن لم تُكتب أهداف في البطاقة');

-- البطاقة فيها أهداف: لا يكتمل قبل تقييمها
reset role;
update public.projects set goals = 'هدف واحد' where id = '10000000-0000-0000-0000-0000000000f2';
delete from public.project_evaluations where project_id = '10000000-0000-0000-0000-0000000000f2';
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.complete_evaluation('10000000-0000-0000-0000-0000000000f2')$$,
                   'وفي البطاقة أهداف لا يكتمل قبل تقييمها');

-- الحجز من المستودع أثناء المعالجة يصل لمسؤول المستودع
reset role;
insert into public.needs (id, project_id, section, project_name, committee, title, qty, source, status, requested_by)
values ('10000000-0000-0000-0000-0000000000f3', '10000000-0000-0000-0000-0000000000f2', 'boys', 'مشروع بلا أهداف',
        'educational', 'كرات', 1, 'purchase', 'new', '00000000-0000-0000-0000-000000000005');
update public.needs set status = 'reserved' where id = '10000000-0000-0000-0000-0000000000f3';
select test.ok(exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-000000000008'
                        and kind = 'need.reserved' and title like '%كرات%'),
               'مسؤول المستودع يُبلَّغ بكل حجز');

-- تنظيف
delete from public.notifications where title like '%كرات%' or body like '%مشروع بلا أهداف%';
delete from public.needs where project_id = '10000000-0000-0000-0000-0000000000f2';
delete from public.project_evaluations where project_id = '10000000-0000-0000-0000-0000000000f2';
delete from public.feedback_responses where project_id = '10000000-0000-0000-0000-0000000000f2';
delete from public.projects where id = '10000000-0000-0000-0000-0000000000f2';
\o
