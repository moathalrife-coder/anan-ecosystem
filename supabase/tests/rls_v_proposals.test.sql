-- اختبارات المرحلة 2: المقترح وسلسلة الاعتماد والتعميد والانتقال بين المراحل.
-- تعتمد على مستخدمي rls_foundation.test.sql (اسم الملف يضمن تشغيله بعدها).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

-- مشرف يكتب مقترحاً
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000040', 'writer@anan.test');
insert into public.profiles (id, full_name, email) values ('00000000-0000-0000-0000-000000000040', 'مشرف كاتب', 'writer@anan.test');
insert into public.user_roles (user_id, role, section) values ('00000000-0000-0000-0000-000000000040', 'supervisor', 'boys');

set role authenticated;

-- ---------------------------------------------------------------- الكتابة
select test.login('00000000-0000-0000-0000-000000000007');
select test.throws($$insert into public.proposals (section, stage_level, name) values ('boys', 'primary', 'مقترح المحاسب')$$,
                   'المحاسب لا يكتب مقترحات');

select test.login('00000000-0000-0000-0000-000000000040');
insert into public.proposals (id, section, stage_level, name, author_id, status)
values ('20000000-0000-0000-0000-000000000001', 'boys', 'primary', 'أشبال عنان 7', '00000000-0000-0000-0000-000000000001', 'commissioned');
select test.ok((select author_id = '00000000-0000-0000-0000-000000000040' and status = 'draft'
                  from public.proposals where id = '20000000-0000-0000-0000-000000000001'),
               'كاتب المقترح وحالته تُضبط في القاعدة لا من العميل');
select test.throws($$select public.submit_proposal('20000000-0000-0000-0000-000000000001')$$, 'لا يُرفع مقترح ناقص البيانات');
update public.proposals
   set type_id = (select id from public.project_types order by sort limit 1),
       starts_on = '2026-09-01', ends_on = '2026-12-01', target_count = 60, meetings_count = 10,
       idea = 'برنامج قيادي للأشبال', goals = 'بناء القيادة والمسؤولية',
       budget = '[{"name":"التطويري","group":"committee","amount":5000},{"name":"الطوارئ","group":"general","amount":1000}]'
 where id = '20000000-0000-0000-0000-000000000001';

select test.login('00000000-0000-0000-0000-000000000003');
select test.ok((select count(*) from public.proposals) = 0, 'قائد المرحلة لا يرى المسودة قبل رفعها');

select test.login('00000000-0000-0000-0000-000000000040');
select test.ok(public.submit_proposal('20000000-0000-0000-0000-000000000001') = 'stage_leader', 'مقترح المشرف يبدأ من قائد المرحلة');
select test.affects_none($$update public.proposals set name = 'تعديل بعد الرفع' where id = '20000000-0000-0000-0000-000000000001'$$,
                         'الكاتب لا يعدّل المقترح بعد رفعه');

-- ---------------------------------------------------------------- السلسلة
select test.login('00000000-0000-0000-0000-000000000010');
select test.ok((select count(*) from public.proposals) = 0, 'قائد مرحلة البنات لا يرى مقترح البنين');
select test.login('00000000-0000-0000-0000-000000000002');
select test.throws($$select public.decide_proposal('20000000-0000-0000-0000-000000000001', 'ok', 'ok', null, null)$$,
                   'مدير المشاريع لا يقرر في خطوة قائد المرحلة');

select test.login('00000000-0000-0000-0000-000000000003');
select test.ok((select count(*) from public.proposals) = 1, 'قائد المرحلة يرى المقترح المرفوع في نطاقه');
select test.throws($$select public.decide_proposal('20000000-0000-0000-0000-000000000001', 'ok', 'back', null, '')$$,
                   'الإعادة تتطلب ملاحظة');
select test.ok(public.decide_proposal('20000000-0000-0000-0000-000000000001', 'ok', 'back', null, 'خفّض بند التطويري') = 'returned',
               'قائد المرحلة يعيد المقترح بملاحظة');

select test.login('00000000-0000-0000-0000-000000000040');
update public.proposals set budget = '[{"name":"التطويري","group":"committee","amount":4000},{"name":"الطوارئ","group":"general","amount":1000}]'
 where id = '20000000-0000-0000-0000-000000000001';
select test.ok(public.submit_proposal('20000000-0000-0000-0000-000000000001') = 'stage_leader', 'المقترح المعاد يرجع لمن أعاده');

select test.login('00000000-0000-0000-0000-000000000003');
select public.decide_proposal('20000000-0000-0000-0000-000000000001', 'ok', 'ok', null, null);
select test.login('00000000-0000-0000-0000-000000000002');
select public.decide_proposal('20000000-0000-0000-0000-000000000001', 'ok', 'ok', null, null);
select test.login('00000000-0000-0000-0000-000000000001');
select test.ok((select step = 'top_management' from public.proposals where id = '20000000-0000-0000-0000-000000000001'),
               'بعد مدير المشاريع يصل للإدارة العليا');
select public.decide_proposal('20000000-0000-0000-0000-000000000001', 'ok', 'ok', null, null);
select test.throws($$select public.commission_proposal('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', null)$$,
                   'التعميد لمدير المشاريع لا للإدارة العليا');

select test.login('00000000-0000-0000-0000-000000000002');
select test.throws($$select public.commission_proposal('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000006', null)$$,
                   'قائد المشروع يجب أن يحمل دور قائد المشروع');
select public.commission_proposal('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'على بركة الله');
reset role;
create temp table t_proj as select id from public.projects where proposal_id = '20000000-0000-0000-0000-000000000001';
grant select on t_proj to authenticated;
set role authenticated;

select test.ok((select current_phase = 2 and stage_leader_id = '00000000-0000-0000-0000-000000000003'
                  from public.projects where proposal_id = '20000000-0000-0000-0000-000000000001'),
               'التعميد ينشئ المشروع في مرحلة التخطيط مع قائد المرحلة الذي اعتمده');
select test.ok((select count(*) from public.project_requirements where project_id = (select id from t_proj))
                 = (select count(*) from public.phase_requirement_templates where active),
               'متطلبات المشروع تُنسخ من القوالب المفعّلة');
select test.ok((select bool_and(done_at is not null) from public.project_requirements
                 where project_id = (select id from t_proj) and phase = 1),
               'متطلبات المرحلة الأولى تكتمل بالتعميد');
select test.ok((select count(*) from public.approvals where entity_id = '20000000-0000-0000-0000-000000000001') = 7,
               'كل خطوة في السلسلة مسجلة');

-- ---------------------------------------------------------------- الانتقال بين المراحل
select test.login('00000000-0000-0000-0000-000000000004');
select test.ok((select count(*) from public.notifications where kind = 'project.assigned') = 1, 'قائد المشروع يصله إشعار التكليف');
select test.throws($$select public.request_phase_advance((select id from t_proj), null, '[]')$$,
                   'لا انتقال والمتطلبات ناقصة بلا استثناء');
select public.request_phase_advance((select id from t_proj), 'جاهزون',
  (select jsonb_agg(jsonb_build_object('requirement_id', id, 'reason', 'تجربة الاستثناء'))
     from public.project_requirements where project_id = (select id from t_proj) and phase = 2));
select test.throws($$select public.request_phase_advance((select id from t_proj), null, '[]')$$, 'طلب انتقال واحد معلّق في كل مرة');

select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.decide_phase_advance((select id from public.phase_transitions where status = 'pending' limit 1), true, null)$$,
                   'المشرف لا يعتمد الانتقال');
select test.login('00000000-0000-0000-0000-000000000003');
select public.decide_phase_advance((select id from public.phase_transitions where status = 'pending' limit 1), true, 'موافق');
select test.ok((select current_phase = 3 from public.projects where id = (select id from t_proj)), 'قائد المرحلة يعتمد الانتقال');
select test.ok((select bool_and(exception_note is not null) from public.project_requirements
                 where project_id = (select id from t_proj) and phase = 2),
               'الاستثناءات المعتمدة تُثبت على المتطلبات بأسبابها');

-- ---------------------------------------------------------------- المتطلبات اليدوية
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.confirm_requirement((select id from public.project_requirements where project_id = (select id from t_proj) and mode = 'manual' and phase = 3 limit 1), 'تم', null)$$,
                   'المشرف لا يثبت متطلبات المشروع');
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.confirm_requirement((select id from public.project_requirements where project_id = (select id from t_proj) and mode = 'auto' and phase = 3 limit 1), 'تم', null)$$,
                   'المتطلب التلقائي لا يُثبت يدوياً');
select public.confirm_requirement((select id from public.project_requirements where project_id = (select id from t_proj) and mode = 'manual' and phase = 3 limit 1),
                                  'رابط الإعلان', null);
select test.ok((select count(*) from public.project_requirements where project_id = (select id from t_proj) and phase = 3 and done_at is not null) = 1,
               'قائد المشروع يثبت المتطلب اليدوي');
select test.affects_none($$update public.project_requirements set done_at = now() where project_id = (select id from t_proj)$$,
                         'لا يُكمل أحد متطلباً تلقائياً بالتعديل المباشر');

-- ---------------------------------------------------------------- السجل والإشعارات
select test.throws($$update public.approvals set note = 'عبث'$$, 'سجل القرارات لا يُعدّل');
select test.login('00000000-0000-0000-0000-000000000040');
select test.ok((select count(*) from public.notifications) >= 2 and not exists (select 1 from public.notifications where kind = 'project.assigned'),
               'كل شخص يرى إشعاراته فقط');
reset role;
select test.ok((select count(*) from public.audit_log where action like 'approval.%') >= 5, 'قرارات الاعتماد في سجل التدقيق');
\o

-- ---------------------------------------------------------------- الملفات
set role authenticated;
select test.login('00000000-0000-0000-0000-000000000004');
insert into storage.objects (bucket_id, name) values ('project-files', 'projects/' || (select id from t_proj) || '/requirements/proof.pdf');
select test.ok((select count(*) from storage.objects) = 1, 'قائد المشروع يرفع ملفاً لمشروعه ويراه');
select test.login('00000000-0000-0000-0000-000000000040');
select test.throws($$insert into storage.objects (bucket_id, name) values ('project-files', 'projects/' || (select id from t_proj) || '/x.pdf')$$,
                   'من لا يعدّل المشروع لا يرفع له ملفات');
select test.ok((select count(*) from storage.objects) = 0, 'من لا يرى المشروع لا يرى ملفاته');
select test.throws($$insert into storage.objects (bucket_id, name) values ('project-files', 'proposals/20000000-0000-0000-0000-000000000001/x.pdf')$$,
                   'لا مرفقات لمقترح بعد تعميده');
reset role;
\o
