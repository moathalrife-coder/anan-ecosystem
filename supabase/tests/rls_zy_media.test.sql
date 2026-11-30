-- اختبارات المواد الإعلامية.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

-- تجهيز: إعلامي (40) في اللجنة الإعلامية، ولقاء، ومتطلب تغطية
reset role;
create temp table t_prev as select status from public.projects where id = '10000000-0000-0000-0000-000000000001';
grant select on t_prev to public;
update public.projects set status = 'active' where id = '10000000-0000-0000-0000-000000000001';
insert into public.team_members (project_id, user_id, committee, is_head)
values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000040', 'media', true)
on conflict do nothing;
insert into public.meetings (id, project_id, meeting_date, start_min, end_min)
values ('20000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', current_date - 1, 960, 1320);
insert into public.committee_plan_items (id, project_id, committee, part, title, data)
values ('60000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 'media', 'coverage', 'صور اللقاء', '{"kind":"صور","count":20,"every":"لقاء"}');
delete from public.notifications where kind like 'media.%';
set role authenticated;

-- الرفع
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.add_media('10000000-0000-0000-0000-000000000001', null, 'صور', null, null,
  '[{"path":"projects/10000000-0000-0000-0000-000000000001/media/a.jpg","name":"a.jpg"}]')$$, 'عضو لجنة أخرى لا يرفع مواد إعلامية');

select test.login('00000000-0000-0000-0000-000000000040');
select test.throws($$select public.add_media('10000000-0000-0000-0000-000000000001', null, 'صور', null, null,
  '[{"path":"projects/10000000-0000-0000-0000-000000000002/media/a.jpg","name":"a.jpg"}]')$$, 'لا يُقبل ملف من مجلد مشروع آخر');
select test.throws($$select public.add_media('10000000-0000-0000-0000-000000000001', null, 'ملصق', null, null,
  '[{"path":"projects/10000000-0000-0000-0000-000000000001/media/a.jpg","name":"a.jpg"}]')$$, 'نوع مادة غير معروف يُرفض');
select test.ok(public.add_media('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-0000000000e1', 'صور',
  '60000000-0000-0000-0000-0000000000e1', 'افتتاح اللقاء',
  '[{"path":"projects/10000000-0000-0000-0000-000000000001/media/a.jpg","name":"a.jpg","mime":"image/jpeg","size":1200},
    {"path":"projects/10000000-0000-0000-0000-000000000001/media/b.jpg","name":"b.jpg","mime":"image/jpeg","size":1300}]') = 2,
  'الإعلامي يرفع دفعة مواد مربوطة باللقاء والمتطلب');
select test.ok((select count(*) = 2 from public.media_items where project_id = '10000000-0000-0000-0000-000000000001'),
               'الإعلامي يرى المواد');
select test.affects_none($$update public.media_items set featured = true$$, 'لا تعديل مباشر على المواد');

reset role;
select test.ok((select count(*) = 3 from public.notifications where kind = 'media.uploaded'
                  and user_id in ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004')),
               'الرفع يُشعر مدير المشاريع وقائد المرحلة وقائد المشروع (إشعار واحد لكل منهم)');
select test.ok(exists (select 1 from public.audit_log where action = 'media.add'), 'الرفع في سجل التدقيق');
set role authenticated;

-- الرؤية
select test.login('00000000-0000-0000-0000-000000000006');
select test.ok((select count(*) = 2 from public.media_items where project_id = '10000000-0000-0000-0000-000000000001'),
               'عضو الفريق يرى مواد مشروعه');
select test.login('00000000-0000-0000-0000-000000000012');
select test.ok((select count(*) = 0 from public.media_items), 'من خارج المشروع لا يرى المواد');
select test.login('00000000-0000-0000-0000-000000000010');
select test.ok((select count(*) = 0 from public.media_items), 'قائد مرحلة البنات لا يرى مواد مشروع البنين');

-- مختارة للنشر والحذف
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.set_media_featured((select id from public.media_items where file_name = 'a.jpg'), true)$$,
                   'غير الإعلامي لا يختار للنشر');
select test.throws($$select public.remove_media((select id from public.media_items where file_name = 'a.jpg'))$$,
                   'غير صاحب المادة لا يحذفها');
select test.login('00000000-0000-0000-0000-000000000040');
select public.set_media_featured((select id from public.media_items where file_name = 'a.jpg'), true);
select test.ok((select featured from public.media_items where file_name = 'a.jpg'), 'الإعلامي يختار مادة للنشر');
select test.login('00000000-0000-0000-0000-000000000004');
select public.remove_media((select id from public.media_items where file_name = 'b.jpg'));
select test.ok((select count(*) = 1 from public.media_items where project_id = '10000000-0000-0000-0000-000000000001'),
               'قائد المشروع يحذف مادة فتختفي');

-- التذكير
select test.login('00000000-0000-0000-0000-000000000006');
select test.throws($$select public.remind_media('10000000-0000-0000-0000-000000000001', 'head', 'ارفع الباقي قبل اللقاء')$$,
                   'المشرف لا يرسل تذكيراً');
select test.login('00000000-0000-0000-0000-000000000003');
select test.ok(public.remind_media('10000000-0000-0000-0000-000000000001', 'both', 'ارفع الباقي قبل اللقاء القادم') = 2,
               'قائد المرحلة يذكّر مسؤول الإعلامية وقائد المشروع');

-- تنظيف
reset role;
delete from public.media_items where project_id = '10000000-0000-0000-0000-000000000001';
delete from public.notifications where kind like 'media.%';
delete from public.committee_plan_items where id = '60000000-0000-0000-0000-0000000000e1';
delete from public.meetings where id = '20000000-0000-0000-0000-0000000000e1';
delete from public.team_members where project_id = '10000000-0000-0000-0000-000000000001' and user_id = '00000000-0000-0000-0000-000000000040' and committee = 'media';
update public.projects p set status = t.status from t_prev t where p.id = '10000000-0000-0000-0000-000000000001';
set role authenticated;
