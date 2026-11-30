-- اختبارات زر «اقترح»
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null
set role authenticated;

create temp table t_sg (id uuid, anon boolean);
grant all on t_sg to public;

select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.submit_suggestion('suggestion', 'site', 'قص', false)$$, 'النص القصير جداً مرفوض');
insert into t_sg select public.submit_suggestion('suggestion', 'site', 'أقترح إضافة تذكير قبل اللقاء بيوم', false), false;
insert into t_sg select public.submit_suggestion('complaint', 'programs', 'تأخر توزيع الوجبات في اللقاء الماضي', true), true;
select test.ok((select count(*) = 2 from public.my_suggestions() m join t_sg t on t.id = m.id), 'المرسل يرى ما أرسله، حتى بدون اسمه');
select test.ok(not exists (select 1 from public.suggestions_inbox()), 'المشرف لا يرى صندوق الاقتراحات');
select test.throws($$select public.answer_suggestion((select id from t_sg limit 1), 'done', 'تم')$$, 'المشرف لا يرد');
select test.throws($$select * from public.suggestions$$, 'لا قراءة مباشرة للجدول');

select test.login('00000000-0000-0000-0000-000000000004');
select test.ok(not exists (select 1 from public.my_suggestions() m join t_sg t on t.id = m.id), 'غيره لا يرى ما أرسله');

select test.login('00000000-0000-0000-0000-000000000002');
select test.ok(exists (select 1 from public.notifications n where n.user_id = '00000000-0000-0000-0000-000000000002' and n.kind = 'suggestion.new'),
               'مدير المشاريع يصله إشعار');
select test.ok((select author is not null from public.suggestions_inbox() i join t_sg t on t.id = i.id where not t.anon), 'الاسم يظهر في الاقتراح العادي');
select test.ok((select author is null from public.suggestions_inbox() i join t_sg t on t.id = i.id where t.anon), 'الاسم مخفي في «بدون اسمي»');
select public.answer_suggestion((select id from t_sg where anon), 'reviewing', 'شكراً، نتابعها مع لجنة الإعاشة');
select test.ok((select status = 'reviewing' and reply is not null from public.suggestions_inbox() i join t_sg t on t.id = i.id where t.anon), 'مدير المشاريع يغيّر الحالة ويرد');

select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select reply = 'شكراً، نتابعها مع لجنة الإعاشة' from public.my_suggestions() m join t_sg t on t.id = m.id where t.anon), 'المرسل يرى الرد');
select test.ok(exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-000000000006' and kind = 'suggestion.reply'), 'المرسل يصله إشعار بالرد');

set role anon;
select test.throws($$select public.submit_suggestion('suggestion', 'site', 'اقتراح من زائر', false)$$, 'الزائر لا يرسل');
select test.throws($$select * from public.suggestions_inbox()$$, 'الزائر لا يرى الصندوق');

reset role;
delete from public.notifications where kind in ('suggestion.new', 'suggestion.reply');
delete from public.suggestions where id in (select id from t_sg);
\o
