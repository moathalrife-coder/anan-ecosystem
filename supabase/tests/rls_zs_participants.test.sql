-- اختبارات المشاركين والمجموعات والملف الصحي.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

-- تجهيز: مشرف من فريق المشروع خارج لجنة التغذية، والمشروع قائم بمستهدف 4
reset role;
insert into public.team_members (project_id, user_id, committee) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000012', 'sports')
on conflict do nothing;
update public.projects set status = 'active', target_count = 4 where id = '10000000-0000-0000-0000-000000000001';
delete from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001'
   and auto_event in ('groups.assigned', 'registrations.target_80');
insert into public.project_requirements (project_id, phase, title, mode, auto_event, owner_label, sort)
values ('10000000-0000-0000-0000-000000000001', 4, 'المجموعات موزعة', 'auto', 'groups.assigned', 'قائد المشروع', 90),
       ('10000000-0000-0000-0000-000000000001', 3, 'المسجلون 80%', 'auto', 'registrations.target_80', 'قائد المشروع', 91);
set role authenticated;

-- من يدير المشاركين
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.save_participant(null, '10000000-0000-0000-0000-000000000001', 'مشارك', 9, null, '0500000001', 'paid', null, null, null, null, null)$$,
                   'المشرف لا يضيف مشاركين');
select test.login('00000000-0000-0000-0000-000000000007');
select test.throws($$select public.save_participant(null, '10000000-0000-0000-0000-000000000001', 'مشارك', 9, null, '0500000001', 'paid', null, null, null, null, null)$$,
                   'المحاسب لا يضيف مشاركين');

select test.login('00000000-0000-0000-0000-000000000004');
create temp table t_g1 as select public.save_group(null, '10000000-0000-0000-0000-000000000001', 'المجموعة 1', '00000000-0000-0000-0000-000000000012') id;
select test.throws($$select public.save_group(null, '10000000-0000-0000-0000-000000000001', 'غريب', '00000000-0000-0000-0000-000000000008')$$,
                   'مشرف المجموعة من فريق المشروع');
create temp table t_g2 as select public.save_group(null, '10000000-0000-0000-0000-000000000001', 'المجموعة 2', null) id;

create temp table t_p1 as select public.save_participant(null, '10000000-0000-0000-0000-000000000001', 'سعد أحمد', 9, 'أحمد', '966501112222',
  'paid', null, null, 'بدون مكسرات', null, '{"condition":"ربو","meds":"بخاخ"}'::jsonb) id;
select test.ok((select guardian_phone = '0501112222' and group_id is not null from public.participants where id = (select id from t_p1)),
               'الجوال يُوحَّد والمشارك يُوزَّع على مجموعة تلقائياً');
select test.throws($$select public.save_participant(null, '10000000-0000-0000-0000-000000000001', ' سعد  أحمد', 9, null, '0501112222', 'paid', null, null, null, null, null)$$,
                   'لا يُسجَّل نفس المشارك مرتين');
select test.throws($$select public.save_participant(null, '10000000-0000-0000-0000-000000000001', 'خالد', 9, null, '0501112223', 'grant', null, null, null, null, null)$$,
                   'المنحة تحتاج نوعها');
select test.throws($$select public.save_participant(null, '10000000-0000-0000-0000-000000000001', 'خالد', 9, null, '12345', 'paid', null, null, null, null, null)$$,
                   'جوال ولي الأمر صحيح');
create temp table t_p2 as select public.save_participant(null, '10000000-0000-0000-0000-000000000001', 'خالد علي', 10, null, '0501112223',
  'grant', 'siblings', null, null, (select id from t_g1), null) id;
select test.ok((select count(*) = 2 from public.participants where project_id = '10000000-0000-0000-0000-000000000001'), 'قائد المشروع يرى مشاركيه');

-- الاستيراد: المكرر والناقص للمراجعة
create temp table t_imp as select public.import_participants('10000000-0000-0000-0000-000000000001', '[
  {"name":"سعد أحمد","age":"9","guardian_phone":"0501112222"},
  {"name":"فهد","age":"11","guardian_phone":"501113333","pay":"paid","allergy":"جلوتين","diet":"بدون جلوتين"},
  {"name":"ناصر","guardian_phone":"0501114444"},
  {"name":"x"}
]'::jsonb) r;
select test.ok((select r->>'added' = '1' and r->>'review' = '2' and r->>'skipped' = '1' from t_imp), 'الاستيراد يفصل الجاهز عن المحتاج لمراجعة');
select test.ok((select review = 'duplicate' and review_of = (select id from t_p1) from public.participants where name = 'سعد أحمد' and status = 'review'),
               'المكرر يُعلَّق مع ربطه بالموجود');
select public.resolve_participant((select id from public.participants where name = 'سعد أحمد' and status = 'review'), 'drop');
select public.resolve_participant((select id from public.participants where name = 'ناصر'), 'keep');
select test.ok((select status = 'active' and group_id is not null from public.participants where name = 'ناصر'), 'المعلّق يُضاف بعد المراجعة');
select test.ok((select count(*) = 4 from public.participants where project_id = '10000000-0000-0000-0000-000000000001'), 'الدمج يحذف المكرر');

-- المجموعات والمتطلب
select test.ok((select done_at is null from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'groups.assigned'),
               'مجموعة بلا مشرف: المتطلب لم يكتمل');
select public.apply_groups('10000000-0000-0000-0000-000000000001',
  jsonb_build_array(jsonb_build_array((select id from t_p1), (select id from t_p2)),
                    (select jsonb_agg(id) from public.participants where name in ('فهد', 'ناصر'))));
select test.ok((select group_id = (select id from t_g1) from public.participants where id = (select id from t_p1))
           and (select bool_and(group_id = (select id from t_g2)) from public.participants where name in ('فهد', 'ناصر')),
               'التوزيع التلقائي يطبَّق على المجموعات بترتيبها');
select public.save_group((select id from t_g2), '10000000-0000-0000-0000-000000000001', 'المجموعة 2', '00000000-0000-0000-0000-000000000005');
select test.ok((select done_at is not null from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'groups.assigned'),
               'كل مشارك في مجموعة ولكل مجموعة مشرف: المتطلب يكتمل');
select test.ok((select done_at is null from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'registrations.target_80'),
               'المؤكدون أقل من 80% من المستهدف');
select public.save_participant((select id from public.participants where name = 'ناصر'), '10000000-0000-0000-0000-000000000001', 'ناصر', 12, null, '0501114444',
  'paid', null, null, null, (select id from t_g2), null);
select test.ok((select done_at is not null from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and auto_event = 'registrations.target_80'),
               'المؤكدون 80% من المستهدف: المتطلب يكتمل');

-- الرؤية والملف الصحي
select test.login('00000000-0000-0000-0000-000000000012');
select test.ok((select count(*) = 2 from public.participants where project_id = '10000000-0000-0000-0000-000000000001'), 'مشرف المجموعة يرى مجموعته فقط');
select test.ok((select count(*) = 1 from public.project_health('10000000-0000-0000-0000-000000000001')), 'مشرف المجموعة يرى الملف الصحي لمجموعته');
select test.ok((select count(*) = 1 from public.participant_history((select id from t_p1))) is not null, 'مشرف المجموعة يرى سجل مشارك مجموعته');
select test.throws($$select public.move_participant((select id from t_p1), (select id from t_g2))$$, 'المشرف لا ينقل المشاركين');
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) = 4 from public.participants where project_id = '10000000-0000-0000-0000-000000000001'), 'لجنة التغذية ترى كل المشاركين');
select test.ok((select diet = 'بدون مكسرات' from public.participants where id = (select id from t_p1)), 'لجنة التغذية ترى الحاجة الغذائية');
select test.ok((select count(*) = 0 from public.project_health('10000000-0000-0000-0000-000000000001')), 'لجنة التغذية لا ترى الملف الصحي');
select test.login('00000000-0000-0000-0000-000000000007');
select test.ok((select count(*) = 0 from public.participants), 'المحاسب لا يرى المشاركين');
select test.login('00000000-0000-0000-0000-000000000010');
select test.ok((select count(*) = 0 from public.participants), 'قسم البنات لا يرى مشاركي البنين');
select test.login('00000000-0000-0000-0000-000000000003');
select test.ok((select count(*) = 2 from public.project_health('10000000-0000-0000-0000-000000000001')), 'قائد المرحلة يرى الملف الصحي كاملاً');
select test.affects_none($$update public.participants set pay = 'paid'$$, 'لا تعديل مباشر على المشاركين');
select test.affects_none($$delete from public.participant_health$$, 'لا حذف مباشر للملف الصحي');

-- الانسحاب والاسترداد
select test.login('00000000-0000-0000-0000-000000000004');
select test.throws($$select public.withdraw_participant((select id from t_p1), 'ظرف عائلي', 'refund', null, 'bank', 'vacant')$$, 'الاسترداد يحتاج المبلغ');
select public.withdraw_participant((select id from t_p1), 'ظرف عائلي', 'refund', 300, 'bank', 'waitlist');
select test.ok((select status = 'withdrawn' and group_id is null and withdraw->>'seat' = 'waitlist' from public.participants where id = (select id from t_p1)),
               'الانسحاب يُسجَّل بسببه ومقعده');
select public.restore_participant((select id from t_p1));
select test.ok((select status = 'active' and group_id = (select id from t_g1) from public.participants where id = (select id from t_p1)), 'التراجع يعيده لمجموعته');
select test.throws($$select public.delete_participant((select id from t_p1))$$, 'من دفع يُسجَّل انسحابه بدل الحذف');
select test.login('00000000-0000-0000-0000-000000000007');
select test.ok((select count(*) >= 1 from public.notifications where kind = 'participant.refund'), 'طلب الاسترداد يصل للمحاسب');
select test.login('00000000-0000-0000-0000-000000000002');
select test.ok((select count(*) >= 1 from public.audit_log where action = 'participant.withdraw'), 'الانسحاب في سجل التدقيق');

-- حذف المجموعة يعيد توزيع أعضائها
select test.login('00000000-0000-0000-0000-000000000004');
select public.delete_group((select id from t_g2));
select test.ok((select bool_and(group_id = (select id from t_g1)) from public.participants where project_id = '10000000-0000-0000-0000-000000000001' and status = 'active'),
               'حذف مجموعة ينقل أعضاءها لمجموعة أخرى');

-- تنظيف
reset role;
delete from public.participants where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.project_groups where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.project_requirements where project_id = '10000000-0000-0000-0000-000000000001' and sort in (90, 91);
delete from public.team_members where user_id = '00000000-0000-0000-0000-000000000012';
set role authenticated;
