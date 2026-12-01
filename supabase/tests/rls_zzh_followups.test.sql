-- متابعات جولة التجربة: إيقاف لجنة، الاحتياج بلا لوجستية، «المطلوب منك»
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null
reset role;

insert into public.projects (id, section, stage_level, name, status, current_phase, leader_id, stage_leader_id)
values ('10000000-0000-0000-0000-0000000000f1', 'boys', 'primary', 'مشروع المتابعات', 'active', 2,
        '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000003');
insert into public.project_requirements (project_id, section, phase, template_id, title, description, mode, auto_event, owner_label, sort)
select '10000000-0000-0000-0000-0000000000f1', 'boys', t.phase, t.id, t.title, t.description, t.mode, t.auto_event, t.owner_label, t.sort
  from public.phase_requirement_templates t where t.active;

select test.ok((select committee = 'logistics' from public.project_requirements
                 where project_id = '10000000-0000-0000-0000-0000000000f1' and auto_event = 'sites.checked'),
               'المتطلب يأخذ لجنته من القالب');
select test.ok((select done_at is null from public.project_requirements
                 where project_id = '10000000-0000-0000-0000-0000000000f1' and auto_event = 'sites.checked'),
               'متطلب لجنة مفعّلة يبقى مطلوباً');

insert into public.needs (project_id, section, project_name, committee, title, qty, source, status, requested_by)
values ('10000000-0000-0000-0000-0000000000f1', 'boys', 'مشروع المتابعات', 'logistics', 'حبال', 2, 'purchase', 'new',
        '00000000-0000-0000-0000-000000000004');
insert into public.project_budgets (project_id, section) values ('10000000-0000-0000-0000-0000000000f1', 'boys') on conflict do nothing;
update public.budget_lines set planned = 500
 where project_id = '10000000-0000-0000-0000-0000000000f1' and committee = 'logistics';
insert into public.budget_lines (project_id, section, name, grp, committee, planned)
values ('10000000-0000-0000-0000-0000000000f1', 'boys', 'بند اختبار عام', 'general', null, 500)
on conflict do nothing;

-- إيقاف اللوجستية والإعلامية
update public.projects set active_committees = array['educational', 'food']::public.committee[]
 where id = '10000000-0000-0000-0000-0000000000f1';

select test.ok((select bool_and(done_at is not null and proof_note like 'لا ينطبق%') from public.project_requirements
                 where project_id = '10000000-0000-0000-0000-0000000000f1' and committee in ('logistics', 'media')),
               'متطلبات اللجنة الموقوفة لا تُطلب');
select test.ok((select done_at is null from public.project_requirements
                 where project_id = '10000000-0000-0000-0000-0000000000f1' and auto_event = 'needs.first_meeting_reserved'),
               'احتياجات اللقاء الأول تبقى مطلوبة (ليست خاصة باللوجستية)');
select test.ok((select status = 'cancelled' from public.needs where project_id = '10000000-0000-0000-0000-0000000000f1'),
               'طلب احتياج اللجنة الموقوفة يُلغى');

set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(not private.can_spend_line((select id from public.budget_lines where project_id = '10000000-0000-0000-0000-0000000000f1' and committee = 'logistics')),
               'لا صرف من بند لجنة موقوفة');
select test.throws($$select public.finalize_budget('10000000-0000-0000-0000-0000000000f1')$$,
                   'لا تُعتمد الميزانية وعلى بند لجنة موقوفة مبلغ');
reset role;
update public.budget_lines set planned = 0 where project_id = '10000000-0000-0000-0000-0000000000f1' and committee = 'logistics';
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select public.finalize_budget('10000000-0000-0000-0000-0000000000f1');
select test.ok((select status = 'final' from public.project_budgets where project_id = '10000000-0000-0000-0000-0000000000f1'),
               'بعد نقل المبلغ تُعتمد الميزانية');

-- الاحتياج بلا لوجستية يصل لقائد المشروع، ويظهر في «المطلوب منك»
reset role;
select test.login('00000000-0000-0000-0000-000000000005');
insert into public.needs (project_id, section, project_name, committee, title, qty, source, status, requested_by)
values ('10000000-0000-0000-0000-0000000000f1', 'boys', 'مشروع المتابعات', 'food', 'أطباق', 40, 'purchase', 'new',
        '00000000-0000-0000-0000-000000000005');
select test.ok(exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-000000000004'
                        and kind = 'need.new' and title like '%أطباق%'),
               'الاحتياج يصل لقائد المشروع إن كانت اللوجستية موقوفة');
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(exists (select 1 from public.my_decisions() where kind = 'need' and project_id = '10000000-0000-0000-0000-0000000000f1'),
               'ويظهر في «المطلوب منك» لقائد المشروع');
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok(not exists (select 1 from public.my_decisions() where project_id = '10000000-0000-0000-0000-0000000000f1'),
               'ولا يظهر لمشرف ليس له القرار');

-- إعادة تفعيل اللجنة تعيد متطلباتها
reset role;
update public.projects set active_committees = array['educational', 'food', 'logistics', 'media']::public.committee[]
 where id = '10000000-0000-0000-0000-0000000000f1';
select test.ok((select bool_and(done_at is null) from public.project_requirements
                 where project_id = '10000000-0000-0000-0000-0000000000f1' and committee in ('logistics', 'media')),
               'إعادة تفعيل اللجنة تعيد متطلباتها');

-- تنظيف
delete from public.notifications where href like '%10000000-0000-0000-0000-0000000000f1%';
delete from public.needs where project_id = '10000000-0000-0000-0000-0000000000f1';
delete from public.budget_lines where project_id = '10000000-0000-0000-0000-0000000000f1';
delete from public.project_budgets where project_id = '10000000-0000-0000-0000-0000000000f1';
delete from public.project_requirements where project_id = '10000000-0000-0000-0000-0000000000f1';
delete from public.projects where id = '10000000-0000-0000-0000-0000000000f1';
\o
