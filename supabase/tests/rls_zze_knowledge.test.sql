-- اختبارات المعرفة: التوصيات، واستخدامها في مشروع، والمشاريع السابقة.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

reset role;
create temp table t_kn as select status from public.projects where id = '10000000-0000-0000-0000-000000000001';
grant select on t_kn to public;
update public.projects set status = 'active' where id = '10000000-0000-0000-0000-000000000001';
set role authenticated;

-- إضافة توصية يدوية
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.add_knowledge('boys', null, 'التخطيط', 'توصية من مشرف', null)$$, 'المشرف لا يضيف توصية يدوية');
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.add_knowledge('girls', null, 'التخطيط', 'توصية للبنات', null)$$, 'قائد مشروع البنين لا يضيف لقسم البنات');
create temp table t_rec (id uuid);
grant all on t_rec to public;
insert into t_rec select public.add_knowledge('boys', 'primary', 'التخطيط', 'حجز الحافلة قبل أسبوعين', 'تأخر الحجز في الموسم الماضي');
select test.ok(exists (select 1 from public.knowledge_recs() r join t_rec t on t.id = r.id where r.mine), 'قائد المشروع يرى توصيته');

select test.login('00000000-0000-0000-0000-000000000006');
select test.ok(exists (select 1 from public.knowledge_recs() r join t_rec t on t.id = r.id), 'مشرف البنين يرى توصيات قسمه');
select test.login('00000000-0000-0000-0000-000000000010');
select test.ok(not exists (select 1 from public.knowledge_recs() r join t_rec t on t.id = r.id), 'قسم البنات لا يرى توصيات البنين');

-- استخدامها في مشروع
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.use_knowledge((select id from t_rec), '10000000-0000-0000-0000-000000000001')$$, 'المشرف لا يضيفها لمشروع');
select test.login('00000000-0000-0000-0000-000000000004');
create temp table t_task (id uuid);
grant all on t_task to public;
insert into t_task select public.use_knowledge((select id from t_rec), '10000000-0000-0000-0000-000000000001');
select test.ok(exists (select 1 from public.tasks t join t_task x on x.id = t.id where t.title like 'توصية: حجز الحافلة%'),
               'استخدام التوصية ينشئ مهمة في المشروع');
select test.ok((select uses = 1 from public.knowledge_recs() r join t_rec t on t.id = r.id), 'التوصية تُحسب «أفادت مشروعاً»');
select test.throws($$select public.use_knowledge((select id from t_rec), '10000000-0000-0000-0000-000000000001')$$, 'لا تُضاف مرتين لنفس المشروع');

-- الحذف
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.remove_knowledge((select id from t_rec))$$, 'غير صاحبها لا يحذفها');
select test.login('00000000-0000-0000-0000-000000000004');
select public.remove_knowledge((select id from t_rec));
select test.ok(not exists (select 1 from public.knowledge_notes n join t_rec t on t.id = n.id), 'صاحب التوصية يحذفها');

-- المشاريع السابقة
reset role;
update public.projects set status = 'closed', closed_at = now() where id = '10000000-0000-0000-0000-000000000001';
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(exists (select 1 from public.past_projects() where id = '10000000-0000-0000-0000-000000000001'), 'المشروع المغلق في المشاريع السابقة');
select test.login('00000000-0000-0000-0000-000000000012');
select test.ok(not exists (select 1 from public.past_projects() where id = '10000000-0000-0000-0000-000000000001'),
               'من خارج المشروع لا يراه في المشاريع السابقة');

set role anon;
select test.throws($$select * from public.knowledge_recs()$$, 'الزائر لا يرى المعرفة');
select test.throws($$select * from public.past_projects()$$, 'الزائر لا يرى المشاريع السابقة');

-- تنظيف
reset role;
update public.projects p set status = t.status, closed_at = null from t_kn t where p.id = '10000000-0000-0000-0000-000000000001';
delete from public.tasks where id in (select id from t_task);
\o
