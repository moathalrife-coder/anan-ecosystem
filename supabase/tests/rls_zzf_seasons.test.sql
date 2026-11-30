-- اختبارات التقارير عبر المواسم
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

reset role;
create temp table t_ss as select status from public.projects where id = '10000000-0000-0000-0000-000000000001';
grant select on t_ss to public;
update public.projects set status = 'active' where id = '10000000-0000-0000-0000-000000000001';
insert into public.budget_lines (project_id, section, name, planned)
select id, section, 'بند اختبار المواسم', 1000 from public.projects where id = '10000000-0000-0000-0000-000000000001'
  and not exists (select 1 from public.budget_lines where project_id = '10000000-0000-0000-0000-000000000001');
set role authenticated;

select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(exists (select 1 from public.season_projects() where id = '10000000-0000-0000-0000-000000000001'), 'قائد المشروع يرى مشروعه في تقارير المواسم');
select test.ok((select spent_pct is not null from public.season_projects() where id = '10000000-0000-0000-0000-000000000001'), 'قائد المشروع يرى نسبة الصرف');
select test.ok((select meetings >= held from public.season_projects() where id = '10000000-0000-0000-0000-000000000001'), 'عدد اللقاءات المنفذة لا يتجاوز المجدولة');

select test.login('00000000-0000-0000-0000-000000000002');
select test.ok((select spent_pct is not null from public.season_projects() where id = '10000000-0000-0000-0000-000000000001'), 'مدير المشاريع يرى نسبة الصرف');

select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select spent_pct is null from public.season_projects() where id = '10000000-0000-0000-0000-000000000001'), 'مشرف بلا صلاحية مالية لا يرى نسبة الصرف');

select test.login('00000000-0000-0000-0000-000000000010');
select test.ok(not exists (select 1 from public.season_projects() where id = '10000000-0000-0000-0000-000000000001'), 'قسم البنات لا يرى مشاريع البنين');
select test.login('00000000-0000-0000-0000-000000000012');
select test.ok(not exists (select 1 from public.season_projects() where id = '10000000-0000-0000-0000-000000000001'), 'من خارج المشروع لا يراه');

-- المشاريع السابقة تُبنى منها
reset role;
update public.projects set status = 'closed', closed_at = now() where id = '10000000-0000-0000-0000-000000000001';
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select spent_pct is null from public.past_projects() where id = '10000000-0000-0000-0000-000000000001'), 'المشاريع السابقة تخفي نسبة الصرف عمن لا يرى المالية');
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(exists (select 1 from public.past_projects() where id = '10000000-0000-0000-0000-000000000001'), 'المغلق ما زال في المشاريع السابقة');

set role anon;
select test.throws($$select * from public.season_projects()$$, 'الزائر لا يرى تقارير المواسم');

reset role;
update public.projects p set status = t.status, closed_at = null from t_ss t where p.id = '10000000-0000-0000-0000-000000000001';
delete from public.budget_lines where name = 'بند اختبار المواسم';
\o
