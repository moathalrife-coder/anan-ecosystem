-- الأسئلة القبلية والبعدية برابط: خيارات بإجابة صحيحة، والإجابات بلا أسماء
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null
reset role;
insert into public.projects (id, section, stage_level, name, status, leader_id, stage_leader_id)
values ('10000000-0000-0000-0000-0000000000f5', 'boys', 'primary', 'مشروع الأسئلة', 'active',
        '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000003');
insert into public.committee_plan_items (id, project_id, section, committee, part, title, data) values
  ('7b000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000f5', 'boys', 'development', 'sessions', 'جلسة القيادة',
   '{"prepost":"يوجد","questions":[
      {"q":"ما أول صفة للقائد؟","a":"الصدق","b":"الصوت العالي","c":"المال","correct":"أ"},
      {"q":"القائد يسمع لفريقه؟","a":"نعم","b":"لا","correct":"أ"}]}'),
  ('7b000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-0000000000f5', 'boys', 'development', 'sessions', 'جلسة ناقصة',
   '{"prepost":"يوجد","questions":["سؤال قديم بلا خيارات"]}'),
  ('7b000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-0000000000f5', 'boys', 'development', 'sessions', 'جلسة بلا أسئلة',
   '{"prepost":"لا يوجد"}');

set role authenticated;
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.open_quiz('7b000000-0000-0000-0000-0000000000a1', 'pre')$$, 'من ليس في اللجنة لا يفتح الرابط');

select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.open_quiz('7b000000-0000-0000-0000-0000000000a2', 'pre')$$, 'سؤال بلا خيارات يُرفض برسالة');
select test.throws($$select public.open_quiz('7b000000-0000-0000-0000-0000000000a3', 'pre')$$, 'لا رابط لجلسة بلا أسئلة قبلية وبعدية');
select public.open_quiz('7b000000-0000-0000-0000-0000000000a1', 'pre');
select test.ok((select jsonb_array_length(q) = 1 and q -> 0 ->> 'phase' = 'pre' and q -> 0 ->> 'pre_token' is not null
                  from public.project_quizzes('10000000-0000-0000-0000-0000000000f5') q),
               'قائد المشروع يفتح رابط القبلية ويرى الرابط');
select test.throws($$select * from public.prepost_quizzes$$, 'لا قراءة مباشرة للجدول');
reset role;
select set_config('test.pre', (select pre_token from public.prepost_quizzes where item_id = '7b000000-0000-0000-0000-0000000000a1'), false);
select set_config('test.post', (select post_token from public.prepost_quizzes where item_id = '7b000000-0000-0000-0000-0000000000a1'), false);

-- المشارك بلا دخول
set role anon;
select test.ok((select f ->> 'phase' = 'pre' and (f ->> 'open')::boolean and f -> 'questions' -> 0 -> 'correct' is null
                  and jsonb_array_length(f -> 'questions' -> 0 -> 'choices') = 3
                  from public.quiz_form(current_setting('test.pre')) f),
               'الزائر يرى الأسئلة والخيارات بلا الإجابة الصحيحة');
select public.submit_quiz(current_setting('test.pre'), '{1,0}');
select public.submit_quiz(current_setting('test.pre'), '{2,1}');
select test.throws($$select public.submit_quiz(current_setting('test.pre'), '{0}')$$, 'يجب الإجابة عن كل سؤال');
select test.throws($$select public.submit_quiz(current_setting('test.pre'), '{0,5}')$$, 'خيار غير موجود يُرفض');
select test.throws($$select public.submit_quiz(current_setting('test.post'), '{0,0}')$$, 'البعدية مغلقة قبل فتحها');
select test.throws($$select * from public.project_quizzes('10000000-0000-0000-0000-0000000000f5')$$, 'الزائر لا يرى النتائج');
select test.throws($$select public.open_quiz('7b000000-0000-0000-0000-0000000000a1', 'post')$$, 'الزائر لا يفتح الروابط');

-- بعد أول إجابة تثبت الأسئلة
reset role;
update public.committee_plan_items set data = jsonb_set(data, '{questions,0,q}', '"سؤال معدّل"') where id = '7b000000-0000-0000-0000-0000000000a1';
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select public.open_quiz('7b000000-0000-0000-0000-0000000000a1', 'post');
set role anon;
select test.ok((select f -> 'questions' -> 0 ->> 'q' = 'ما أول صفة للقائد؟' from public.quiz_form(current_setting('test.post')) f),
               'الأسئلة تثبت بعد أول إجابة حتى تبقى المقارنة عادلة');
select test.throws($$select public.submit_quiz(current_setting('test.pre'), '{0,0}')$$, 'القبلية تُغلق حين تُفتح البعدية');
select test.ok((select r ->> 'correct' = '2' from public.submit_quiz(current_setting('test.post'), '{0,0}') r), 'البعدية تعطي المشارك نتيجته');
select public.submit_quiz(current_setting('test.post'), '{0,1}');

-- المقارنة
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000003');
select test.ok((select (q -> 0 -> 'pre' ->> 'n')::int = 2 and (q -> 0 -> 'pre' ->> 'pct')::int = 25
                   and (q -> 0 -> 'post' ->> 'n')::int = 2 and (q -> 0 -> 'post' ->> 'pct')::int = 75
                   and (q -> 0 -> 'questions' -> 0 ->> 'pre')::int = 0 and (q -> 0 -> 'questions' -> 0 ->> 'post')::int = 100
                  from public.project_quizzes('10000000-0000-0000-0000-0000000000f5') q),
               'قائد المرحلة يرى المقارنة (25% قبل و75% بعد)');
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select q -> 0 ->> 'pre_token' is null from public.project_quizzes('10000000-0000-0000-0000-0000000000f5') q),
               'من لا يكتب الخطة لا يرى الروابط');
select test.login('00000000-0000-0000-0000-000000000010');
select test.ok((select jsonb_array_length(q) = 0 from public.project_quizzes('10000000-0000-0000-0000-0000000000f5') q),
               'القسم الآخر لا يرى شيئاً');

-- الإغلاق والمشروع المغلق
select test.login('00000000-0000-0000-0000-000000000004');
select public.open_quiz('7b000000-0000-0000-0000-0000000000a1', 'closed');
set role anon;
select test.throws($$select public.submit_quiz(current_setting('test.post'), '{0,0}')$$, 'الرابط المغلق لا يقبل إجابات');
select test.ok((select not (f ->> 'open')::boolean from public.quiz_form(current_setting('test.post')) f), 'والصفحة تقول إنه مغلق');

-- تنظيف
reset role;
delete from public.projects where id = '10000000-0000-0000-0000-0000000000f5';
\o

-- التحديث اللحظي: الإشعارات وجداول المشروع ضمن النشر، والأسئلة القبلية والبعدية ليست فيه
\o /dev/null
select test.ok((select count(*) = 14 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'),
               'جداول التحديث اللحظي الأربعة عشر ضمن النشر');
select test.ok(not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                            and tablename in ('prepost_answers', 'supervisor_sensitive', 'participant_health', 'audit_log')),
               'لا تُنشر الجداول الحساسة');
\o
