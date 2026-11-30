-- اختبارات التقييم الختامي ورابط رأي المشاركين والتقرير الختامي.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

reset role;
grant usage on schema test to anon;
grant usage on sequence test.results_n_seq to anon;
grant execute on all functions in schema test to anon;
grant insert, select on test.results to anon;
create temp table t_ev as select status, current_phase from public.projects where id = '10000000-0000-0000-0000-000000000001';
grant select on t_ev to public;
update public.projects set status = 'active', current_phase = 4, goals = E'بناء عادات يومية\nتنمية روح الفريق'
 where id = '10000000-0000-0000-0000-000000000001';
insert into public.project_requirements (project_id, section, phase, title, mode, auto_event, owner_label)
values ('10000000-0000-0000-0000-000000000001', 'boys', 6, 'التقييم الختامي مكتمل', 'auto', 'evaluation.complete', 'قائد المشروع'),
       ('10000000-0000-0000-0000-000000000001', 'boys', 6, 'التقرير الختامي معتمد', 'auto', 'report.approved', 'قائد المرحلة');
insert into public.participants (id, project_id, section, name) values
  ('70000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 'boys', 'سعد محمد'),
  ('70000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-000000000001', 'boys', 'خالد علي');
set role authenticated;

-- قبل التنفيذ لا تقييم
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.save_evaluation('10000000-0000-0000-0000-000000000001', '[]', null)$$,
                   'التقييم الختامي لا يبدأ قبل مرحلة التنفيذ');
reset role;
update public.projects set current_phase = 5 where id = '10000000-0000-0000-0000-000000000001';
set role authenticated;

-- الصلاحيات
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.save_evaluation('10000000-0000-0000-0000-000000000001', '[]', null)$$,
                   'عضو الفريق لا يكتب التقييم');
select test.throws($$select public.open_feedback('10000000-0000-0000-0000-000000000001')$$, 'عضو الفريق لا يفتح رابط التقييم');

select test.login('00000000-0000-0000-0000-000000000004');
select public.save_evaluation('10000000-0000-0000-0000-000000000001',
  '[{"text":"بناء عادات يومية","level":"achieved"},{"text":"تنمية روح الفريق","level":null}]', 'ملاحظة');
select test.ok((select jsonb_array_length(goals) = 2 from public.project_evaluations
                 where project_id = '10000000-0000-0000-0000-000000000001'), 'قائد المشروع يحفظ تقييم الأهداف');
select test.throws($$select public.save_evaluation('10000000-0000-0000-0000-000000000001', '[{"text":"هدف","level":"great"}]', null)$$,
                   'مستوى تحقق غير معروف يُرفض');
select test.throws($$select public.complete_evaluation('10000000-0000-0000-0000-000000000001')$$, 'لا يكتمل وهدف بلا مستوى');
select public.save_evaluation('10000000-0000-0000-0000-000000000001',
  '[{"text":"بناء عادات يومية","level":"achieved"},{"text":"تنمية روح الفريق","level":"partial"}]', null);
select test.throws($$select public.complete_evaluation('10000000-0000-0000-0000-000000000001')$$, 'لا يكتمل بلا رأي المشاركين');

-- رابطا الرأي: واحد للمشاركين وواحد لأولياء الأمور
select public.open_feedback('10000000-0000-0000-0000-000000000001');
create temp table t_tok (who text, t text);
grant all on t_tok to public;
insert into t_tok select who, token from public.feedback_forms where project_id = '10000000-0000-0000-0000-000000000001';
select test.ok((select count(distinct t) = 2 and bool_and(length(t) = 32) from t_tok), 'فتح التقييم ينشئ رابطين مختلفين');
select public.open_feedback('10000000-0000-0000-0000-000000000001');
select test.ok((select count(*) = 2 from public.feedback_forms f join t_tok x on x.t = f.token), 'إعادة الفتح تحفظ نفس الرابطين');

set role anon;
select test.ok((select (public.feedback_form((select t from t_tok where who = 'guardian')) ->> 'who') = 'guardian'),
               'الزائر يرى استبانة أولياء الأمور برابطها');
select test.ok((select (public.feedback_form((select t from t_tok where who = 'participant')) -> 'questions' ->> 0) = 'استمتاعك بالبرنامج'),
               'لكل فئة أسئلتها');
select test.ok(public.feedback_form('00000000000000000000000000000000') is null, 'رمز خاطئ لا يعرض شيئاً');
select public.submit_feedback((select t from t_tok where who = 'participant'), array[5, 4, 5], 'شكراً');
select public.submit_feedback((select t from t_tok where who = 'participant'), array[5, 4, 4], null);
select public.submit_feedback((select t from t_tok where who = 'guardian'), array[4, 4, 3], null);
select test.throws($$select public.submit_feedback((select t from t_tok where who = 'guardian'), array[5, 9, 5], null)$$, 'الدرجة من 1 إلى 5');
select test.throws($$select public.submit_feedback((select t from t_tok where who = 'guardian'), array[5, 5], null)$$, 'كل الأسئلة مطلوبة');
select test.throws($$select count(*) from public.feedback_responses$$, 'الزائر لا يقرأ الردود');
select test.throws($$select count(*) from public.feedback_forms$$, 'الزائر لا يقرأ الروابط');
set role authenticated;

select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) = 0 from public.feedback_responses), 'عضو الفريق لا يرى الردود');
select test.ok((select count(*) = 0 from public.feedback_forms), 'عضو الفريق لا يرى الروابط');
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok((select count(*) = 3 from public.feedback_responses), 'قائد المشروع يرى الردود');
select public.close_feedback('10000000-0000-0000-0000-000000000001');
set role anon;
select test.throws($$select public.submit_feedback((select t from t_tok where who = 'guardian'), array[5, 5, 5], null)$$, 'الرابط المغلق لا يقبل ردوداً');
set role authenticated;

-- تقييم الفريق
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.complete_evaluation('10000000-0000-0000-0000-000000000001')$$, 'لا يكتمل وفي الفريق من لم يُقيَّم');
select test.throws($$select public.rate_team_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000012', 'أ', null)$$,
                   'لا يُقيَّم من ليس في الفريق');
select test.throws($$select public.rate_team_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', 'ممتاز', null)$$,
                   'التقييم أ أو ب أو ج أو د');
select public.rate_team_member('10000000-0000-0000-0000-000000000001', u, 'ب', null)
  from (select distinct user_id u from public.team_members
         where project_id = '10000000-0000-0000-0000-000000000001' and user_id <> '00000000-0000-0000-0000-000000000004') x;
select public.rate_team_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', 'أ', 'مسؤول متميز');
select test.login('00000000-0000-0000-0000-000000000005');
select test.ok((select count(*) = 0 from public.project_team_ratings), 'المشرف لا يرى تقييمات الفريق');
select test.login('00000000-0000-0000-0000-000000000003');
select test.ok((select count(*) > 0 from public.project_team_ratings), 'قائد المرحلة يرى تقييمات الفريق');

select test.login('00000000-0000-0000-0000-000000000004');
select public.complete_evaluation('10000000-0000-0000-0000-000000000001');
select test.ok((select status = 'complete' and raters = 3 and (scores -> 'participant' -> 0 ->> 'v')::numeric = 5
                    and (scores -> 'participant' -> 2 ->> 'v')::numeric = 4.5 and (scores -> 'guardian' -> 2 ->> 'v')::numeric = 3
                    and (raters_by ->> 'guardian')::int = 1
                  from public.project_evaluations where project_id = '10000000-0000-0000-0000-000000000001'),
               'الاكتمال يحفظ متوسط رأي المشاركين وعددهم');
select test.throws($$select public.save_evaluation('10000000-0000-0000-0000-000000000001', '[]', null)$$, 'التقييم المكتمل لا يتغير');
reset role;
select test.ok((select rating = 'أ' from public.supervisor_profiles where user_id = '00000000-0000-0000-0000-000000000005'),
               'تقييم المشرف يُحفظ في ملفه');
select test.ok((select done_at is not null from public.project_requirements
                 where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'evaluation.complete'),
               'متطلب «التقييم الختامي مكتمل» يكتمل تلقائياً');
select test.ok((select bool_and(not open) from public.feedback_forms where project_id = '10000000-0000-0000-0000-000000000001'),
               'الاكتمال يغلق الرابطين');
set role authenticated;

-- إعادة الفتح
select test.login('00000000-0000-0000-0000-000000000004');
select public.reopen_evaluation('10000000-0000-0000-0000-000000000001');
reset role;
select test.ok((select done_at is null from public.project_requirements
                 where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'evaluation.complete'),
               'إعادة الفتح ترجع المتطلب ناقصاً');
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
select public.complete_evaluation('10000000-0000-0000-0000-000000000001');

-- التقرير
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.save_report('10000000-0000-0000-0000-000000000001', array['x y'], '{}', null)$$, 'عضو الفريق لا يكتب التقرير');
select test.ok((public.project_report_stats('10000000-0000-0000-0000-000000000001') ? 'participants'), 'عضو الفريق يرى أرقام التقرير');
select test.login('00000000-0000-0000-0000-000000000012');
select test.throws($$select public.project_report_stats('10000000-0000-0000-0000-000000000001')$$, 'من خارج المشروع لا يرى أرقام التقرير');

select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.submit_report('10000000-0000-0000-0000-000000000001')$$, 'لا يُرسل تقرير فارغ');
select public.save_report('10000000-0000-0000-0000-000000000001', array['الالتزام بالوقت', ' ', 'تفاعل المشاركين'], array['تذكير الأهالي'], 'ملخص');
select test.ok((select cardinality(went_well) = 2 from public.project_reports where project_id = '10000000-0000-0000-0000-000000000001'),
               'الأسطر الفارغة تُحذف');
select public.submit_report('10000000-0000-0000-0000-000000000001');
select test.throws($$select public.save_report('10000000-0000-0000-0000-000000000001', array['تعديل'], '{}', null)$$,
                   'التقرير المرسل لا يتغير');
select test.throws($$select public.reopen_evaluation('10000000-0000-0000-0000-000000000001')$$, 'لا يُعاد فتح التقييم بعد إرسال التقرير');
select test.throws($$select public.decide_report('10000000-0000-0000-0000-000000000001', true, null)$$, 'قائد المشروع لا يعتمد تقريره');
select test.login('00000000-0000-0000-0000-000000000010');
select test.throws($$select public.decide_report('10000000-0000-0000-0000-000000000001', true, null)$$, 'قائد مرحلة البنات لا يعتمد تقرير البنين');
select test.login('00000000-0000-0000-0000-000000000003');
select test.throws($$select public.decide_report('10000000-0000-0000-0000-000000000001', false, '')$$, 'الإعادة تحتاج سبباً');
select public.decide_report('10000000-0000-0000-0000-000000000001', false, 'أضف أرقام الحضور');
select test.login('00000000-0000-0000-0000-000000000004');
select public.save_report('10000000-0000-0000-0000-000000000001', array['الالتزام بالوقت'], array['تذكير الأهالي'], 'ملخص محدث');
select public.submit_report('10000000-0000-0000-0000-000000000001');
select test.login('00000000-0000-0000-0000-000000000003');
select public.decide_report('10000000-0000-0000-0000-000000000001', true, null);
reset role;
select test.ok((select status = 'approved' from public.project_reports where project_id = '10000000-0000-0000-0000-000000000001'),
               'قائد المرحلة يعتمد التقرير');
select test.ok((select done_at is not null from public.project_requirements
                 where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'report.approved'),
               'متطلب «التقرير الختامي معتمد» يكتمل تلقائياً');
select test.ok(exists (select 1 from public.notifications where kind = 'report.approved' and user_id = '00000000-0000-0000-0000-000000000004'),
               'قائد المشروع يصله إشعار الاعتماد');
select test.ok(exists (select 1 from public.audit_log where action = 'report.approve'), 'الاعتماد في سجل التدقيق');
select test.ok((select mode = 'auto' from public.phase_requirement_templates where title = 'التقرير الختامي معتمد'),
               'قالب «التقرير الختامي معتمد» صار تلقائياً');
set role authenticated;
select test.affects_none($$update public.project_reports set status = 'draft'$$, 'لا تعديل مباشر على التقرير');

-- تنظيف
reset role;
delete from public.project_reports where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.project_evaluations where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.project_team_ratings where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.feedback_responses where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.feedback_forms where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.participants where id in ('70000000-0000-0000-0000-0000000000f1', '70000000-0000-0000-0000-0000000000f2');
delete from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and phase = 6
   and auto_event in ('evaluation.complete', 'report.approved');
update public.projects p set status = t.status, current_phase = t.current_phase from t_ev t
 where p.id = '10000000-0000-0000-0000-000000000001';
\o
