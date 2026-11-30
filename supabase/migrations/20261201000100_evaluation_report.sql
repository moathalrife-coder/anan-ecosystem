-- المرحلة 8 (أ): التقييم الختامي والتقرير الختامي.
-- التقييم: تحقق أهداف المشروع، ورأي المشاركين وأولياء الأمور (رابط للمشاركين ورابط لأولياء الأمور، بدون دخول)، وتقييم الفريق (أ–د).
-- التقرير: يُبنى من صفحات المشروع، ويضيف القائد ما نجح وما يحتاج تحسيناً، ويعتمده قائد المرحلة.

create table public.project_evaluations (
  project_id    uuid primary key references public.projects (id) on delete cascade,
  section       public.section not null,
  -- [{text, level: achieved|partial|missed}]
  goals         jsonb not null default '[]'::jsonb check (jsonb_typeof(goals) = 'array'),
  -- لقطة الرأي عند الاكتمال: {participant: [{q, v}], guardian: [{q, v}]} متوسطات من 5
  scores        jsonb not null default '{}'::jsonb check (jsonb_typeof(scores) = 'object'),
  raters        int check (raters is null or raters between 0 and 100000),
  raters_by     jsonb not null default '{}'::jsonb check (jsonb_typeof(raters_by) = 'object'),
  note          text check (note is null or length(note) <= 1000),
  status        text not null default 'draft' check (status in ('draft', 'complete')),
  completed_by  uuid references public.profiles (id),
  completed_at  timestamptz,
  updated_at    timestamptz not null default now()
);
create trigger project_evaluations_section before insert or update on public.project_evaluations
  for each row execute function private.team_member_section();

create table public.project_team_ratings (
  project_id  uuid not null references public.projects (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  section     public.section not null,
  rating      text not null check (rating in ('أ', 'ب', 'ج', 'د')),
  note        text check (note is null or length(note) <= 300),
  rated_by    uuid references public.profiles (id),
  rated_at    timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index project_team_ratings_user_idx on public.project_team_ratings (user_id);
create trigger project_team_ratings_section before insert or update on public.project_team_ratings
  for each row execute function private.team_member_section();

-- رأي المشاركين وأولياء الأمور: رابط لكل فئة في المشروع، يُرسل في قروبها. يُفتحان ويُغلقان معاً.
create table public.feedback_forms (
  project_id  uuid not null references public.projects (id) on delete cascade,
  who         text not null check (who in ('participant', 'guardian')),
  section     public.section not null,
  token       text not null unique check (token ~ '^[0-9a-f]{32}$'),
  open        boolean not null default true,
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  primary key (project_id, who)
);
create trigger feedback_forms_section before insert or update on public.feedback_forms
  for each row execute function private.team_member_section();

create table public.feedback_responses (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  section     public.section not null,
  who         text not null check (who in ('participant', 'guardian')),
  scores      smallint[] not null,
  comment     text check (comment is null or length(comment) <= 500),
  created_at  timestamptz not null default now()
);
create index feedback_responses_project_idx on public.feedback_responses (project_id, created_at);
create trigger feedback_responses_section before insert or update on public.feedback_responses
  for each row execute function private.team_member_section();

-- أسئلة كل فئة (مرآة لـ FEEDBACK_QUESTIONS في الواجهة)
create function private.feedback_questions(w text, s public.section) returns text[]
language sql immutable set search_path = '' as $$
  select case w
    when 'participant' then array['استمتاعك بالبرنامج', 'استفادتك من الدورات', 'الفعاليات والمسابقات']
    when 'guardian' then array['رضاك عن البرنامج', case when s = 'girls' then 'أثر البرنامج على ابنتك' else 'أثر البرنامج على ابنك' end,
                               'التنظيم والتواصل معكم']
  end
$$;

create table public.project_reports (
  project_id     uuid primary key references public.projects (id) on delete cascade,
  section        public.section not null,
  went_well      text[] not null default '{}',
  improve        text[] not null default '{}',
  leader_note    text check (leader_note is null or length(leader_note) <= 2000),
  status         text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'returned')),
  submitted_by   uuid references public.profiles (id),
  submitted_at   timestamptz,
  decided_by     uuid references public.profiles (id),
  decided_at     timestamptz,
  decision_note  text check (decision_note is null or length(decision_note) <= 1000),
  updated_at     timestamptz not null default now()
);
create trigger project_reports_section before insert or update on public.project_reports
  for each row execute function private.team_member_section();

-- «التقرير الختامي معتمد» يكتمل تلقائياً عند اعتماده
update public.phase_requirement_templates set mode = 'auto', auto_event = 'report.approved'
 where phase = 6 and title = 'التقرير الختامي معتمد' and mode = 'manual';
update public.project_requirements set mode = 'auto', auto_event = 'report.approved'
 where phase = 6 and title = 'التقرير الختامي معتمد' and mode = 'manual' and done_at is null;

-- ---------------------------------------------------------------------
create function private.closing_editor(pid uuid) returns public.projects
language plpgsql stable security definer set search_path = '' as $$
declare pr public.projects;
begin
  select * into pr from public.projects where id = pid;
  if not found or not private.can_edit_project(pid) then
    raise exception 'التقييم والتقرير لقائد المشروع ومن فوقه' using errcode = 'insufficient_privilege';
  end if;
  if pr.status <> 'active' then
    raise exception 'المشروع ليس جارياً' using errcode = 'check_violation';
  end if;
  if pr.current_phase < 5 then
    raise exception 'التقييم الختامي يبدأ من مرحلة التنفيذ' using errcode = 'check_violation';
  end if;
  return pr;
end $$;

create function private.report_locked(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.project_reports where project_id = pid and status in ('submitted', 'approved'))
$$;

create function private.can_decide_report(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects p
                   join public.project_reports r on r.project_id = p.id
                  where p.id = pid and r.status = 'submitted' and r.submitted_by is distinct from private.effective_uid()
                    and (private.has_role_in('stage_leader', p.section, p.stage_level)
                         or private.has_role_in('project_manager', p.section, null)))
$$;

create function private.team_users(pid uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct user_id from public.team_members where project_id = pid
$$;

-- ---------------------------------------------------------------------
create function public.save_evaluation(p_project uuid, p_goals jsonb, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.projects; g jsonb;
begin
  pr := private.closing_editor(p_project);
  if private.report_locked(p_project) then
    raise exception 'التقرير أُرسل للاعتماد؛ لا يتغير التقييم' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.project_evaluations where project_id = p_project and status = 'complete') then
    raise exception 'التقييم مكتمل. أعد فتحه للتعديل' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(coalesce(p_goals, 'null')) <> 'array' or jsonb_array_length(p_goals) > 30 then
    raise exception 'بيانات غير صالحة' using errcode = 'check_violation';
  end if;
  for g in select * from jsonb_array_elements(p_goals) loop
    if length(btrim(coalesce(g ->> 'text', ''))) not between 2 and 500
       or (g ->> 'level') is not null and (g ->> 'level') not in ('achieved', 'partial', 'missed') then
      raise exception 'هدف غير صالح' using errcode = 'check_violation';
    end if;
  end loop;
  insert into public.project_evaluations (project_id, goals, note)
  values (p_project, p_goals, nullif(left(btrim(coalesce(p_note, '')), 1000), ''))
  on conflict (project_id) do update set goals = excluded.goals, note = excluded.note, updated_at = now();
end $$;

create function public.rate_team_member(p_project uuid, p_user uuid, p_rating text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.projects;
begin
  pr := private.closing_editor(p_project);
  if private.report_locked(p_project)
     or exists (select 1 from public.project_evaluations where project_id = p_project and status = 'complete') then
    raise exception 'التقييم مكتمل. أعد فتحه للتعديل' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.team_members where project_id = p_project and user_id = p_user) then
    raise exception 'ليس من فريق المشروع' using errcode = 'check_violation';
  end if;
  if p_user = private.effective_uid() then
    raise exception 'لا يقيّم أحد نفسه' using errcode = 'check_violation';
  end if;
  if p_rating is null then
    delete from public.project_team_ratings where project_id = p_project and user_id = p_user;
    return;
  end if;
  if p_rating not in ('أ', 'ب', 'ج', 'د') then
    raise exception 'التقييم أ أو ب أو ج أو د' using errcode = 'check_violation';
  end if;
  insert into public.project_team_ratings (project_id, user_id, rating, note, rated_by)
  values (p_project, p_user, p_rating, nullif(left(btrim(coalesce(p_note, '')), 300), ''), private.effective_uid())
  on conflict (project_id, user_id) do update set rating = excluded.rating, note = excluded.note,
                                                  rated_by = excluded.rated_by, rated_at = now();
end $$;

create function public.complete_evaluation(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; e public.project_evaluations; v_missing int;
begin
  pr := private.closing_editor(p_project);
  select * into e from public.project_evaluations where project_id = p_project for update;
  if not found then raise exception 'ابدأ بتقييم الأهداف' using errcode = 'check_violation'; end if;
  if e.status = 'complete' then raise exception 'التقييم مكتمل' using errcode = 'check_violation'; end if;
  if jsonb_array_length(e.goals) = 0
     or exists (select 1 from jsonb_array_elements(e.goals) g where g ->> 'level' is null) then
    raise exception 'حدد مستوى تحقق كل هدف' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.feedback_responses where project_id = p_project) then
    raise exception 'لم يصل أي تقييم بعد. افتح روابط التقييم وأرسلها' using errcode = 'check_violation';
  end if;
  select count(*) into v_missing from private.team_users(p_project) u
   where u <> pr.leader_id and not exists (select 1 from public.project_team_ratings r where r.project_id = p_project and r.user_id = u);
  if v_missing > 0 then
    raise exception 'بقي % من الفريق بلا تقييم', v_missing using errcode = 'check_violation';
  end if;
  -- لقطة الرأي، وإغلاق الرابطين
  update public.project_evaluations set status = 'complete', completed_by = private.effective_uid(), completed_at = now(),
         scores = private.feedback_summary(p_project), raters = (select count(*) from public.feedback_responses where project_id = p_project),
         raters_by = (select jsonb_build_object('participant', count(*) filter (where who = 'participant'),
                                                'guardian', count(*) filter (where who = 'guardian'))
                        from public.feedback_responses where project_id = p_project),
         updated_at = now() where project_id = p_project;
  update public.feedback_forms set open = false where project_id = p_project;
  -- يُحفظ آخر تقييم في ملف المشرف
  insert into public.supervisor_profiles (user_id, rating, updated_by)
  select r.user_id, r.rating, private.effective_uid() from public.project_team_ratings r where r.project_id = p_project
  on conflict (user_id) do update set rating = excluded.rating, updated_by = excluded.updated_by;
  perform private.fire_event(p_project, 'evaluation.complete');
  perform private.write_audit('evaluation.complete', 'project_evaluations', p_project::text,
    jsonb_build_object('project', pr.name, 'goals', e.goals, 'raters', e.raters), null, pr.section);
end $$;

create function public.reopen_evaluation(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects;
begin
  pr := private.closing_editor(p_project);
  if private.report_locked(p_project) then
    raise exception 'التقرير أُرسل للاعتماد؛ لا يُعاد فتح التقييم' using errcode = 'check_violation';
  end if;
  update public.project_evaluations set status = 'draft', completed_by = null, completed_at = null, updated_at = now()
   where project_id = p_project and status = 'complete';
  if not found then raise exception 'التقييم ليس مكتملاً' using errcode = 'check_violation'; end if;
  update public.project_requirements set done_at = null, done_by = null
   where project_id = p_project and mode = 'auto' and auto_event = 'evaluation.complete';
  perform private.write_audit('evaluation.reopen', 'project_evaluations', p_project::text,
    jsonb_build_object('project', pr.name), null, pr.section);
end $$;

-- ---------------------------------------------------------------------
-- روابط الرأي
create function private.feedback_summary(pid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(w.who, (
           select coalesce(jsonb_agg(jsonb_build_object('q', q.t, 'v',
                    (select round(avg(r.scores[q.i]), 1) from public.feedback_responses r
                      where r.project_id = pid and r.who = w.who and r.scores[q.i] between 1 and 5)) order by q.i), '[]')
             from unnest(private.feedback_questions(w.who, (select section from public.projects where id = pid))) with ordinality q(t, i)))
    from (values ('participant'), ('guardian')) w(who)
$$;

create function public.open_feedback(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects;
begin
  pr := private.closing_editor(p_project);
  if exists (select 1 from public.project_evaluations where project_id = p_project and status = 'complete') then
    raise exception 'التقييم مكتمل. أعد فتحه أولاً' using errcode = 'check_violation';
  end if;
  insert into public.feedback_forms (project_id, who, token, created_by)
  select p_project, w, replace(gen_random_uuid()::text, '-', ''), private.effective_uid()
    from unnest(array['participant', 'guardian']) w
  on conflict (project_id, who) do update set open = true;
  perform private.write_audit('feedback.open', 'feedback_forms', p_project::text, jsonb_build_object('project', pr.name), null, pr.section);
end $$;

create function public.close_feedback(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects;
begin
  pr := private.closing_editor(p_project);
  update public.feedback_forms set open = false where project_id = p_project;
  perform private.write_audit('feedback.close', 'feedback_forms', p_project::text, jsonb_build_object('project', pr.name), null, pr.section);
end $$;

-- للعموم (بدون دخول): يعرض الاستبانة بالرابط
create function public.feedback_form(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('project', p.name, 'who', f.who, 'section', p.section, 'open', f.open, 'questions', to_jsonb(private.feedback_questions(f.who, p.section)))
    from public.feedback_forms f join public.projects p on p.id = f.project_id
   where f.token = p_token and p.status = 'active'
$$;

create function public.submit_feedback(p_token text, p_scores int[], p_comment text) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.feedback_forms; n int;
begin
  select * into f from public.feedback_forms where token = p_token;
  if not found or not f.open or not exists (select 1 from public.projects where id = f.project_id and status = 'active') then
    raise exception 'التقييم مغلق' using errcode = 'check_violation';
  end if;
  n := cardinality(private.feedback_questions(f.who, f.section));
  if coalesce(cardinality(p_scores), 0) <> n or exists (select 1 from unnest(p_scores) x where x is null or x not between 1 and 5) then
    raise exception 'قيّم كل سؤال من 1 إلى 5' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.feedback_responses where project_id = f.project_id and who = f.who) >= 3000 then
    raise exception 'التقييم مغلق' using errcode = 'check_violation';
  end if;
  insert into public.feedback_responses (project_id, who, scores, comment)
  values (f.project_id, f.who, p_scores::smallint[], nullif(left(btrim(coalesce(p_comment, '')), 500), ''));
end $$;

-- ---------------------------------------------------------------------
create function private.clean_lines(a text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(left(btrim(x), 300) order by o), '{}')
    from unnest(coalesce(a, '{}')) with ordinality t(x, o) where length(btrim(x)) >= 2 and o <= 20
$$;

create function public.save_report(p_project uuid, p_went_well text[], p_improve text[], p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.projects;
begin
  pr := private.closing_editor(p_project);
  if private.report_locked(p_project) then
    raise exception 'التقرير أُرسل للاعتماد' using errcode = 'check_violation';
  end if;
  insert into public.project_reports (project_id, went_well, improve, leader_note)
  values (p_project, private.clean_lines(p_went_well), private.clean_lines(p_improve), nullif(left(btrim(coalesce(p_note, '')), 2000), ''))
  on conflict (project_id) do update set went_well = excluded.went_well, improve = excluded.improve,
                                         leader_note = excluded.leader_note, updated_at = now();
end $$;

create function public.submit_report(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; r public.project_reports;
begin
  pr := private.closing_editor(p_project);
  if not exists (select 1 from public.project_evaluations where project_id = p_project and status = 'complete') then
    raise exception 'أكمل التقييم الختامي أولاً' using errcode = 'check_violation';
  end if;
  select * into r from public.project_reports where project_id = p_project for update;
  if not found or (cardinality(r.went_well) = 0 and cardinality(r.improve) = 0) then
    raise exception 'اكتب ما نجح وما يحتاج تحسيناً' using errcode = 'check_violation';
  end if;
  if r.status in ('submitted', 'approved') then
    raise exception 'التقرير أُرسل للاعتماد' using errcode = 'check_violation';
  end if;
  update public.project_reports set status = 'submitted', submitted_by = private.effective_uid(), submitted_at = now(),
         decided_by = null, decided_at = null, updated_at = now()
   where project_id = p_project;
  if pr.stage_leader_id is not null and pr.stage_leader_id is distinct from private.effective_uid() then
    perform private.notify(pr.stage_leader_id, 'report.pending', 'تقرير ختامي بانتظار اعتمادك', pr.name,
                           '/projects/' || pr.id || '/closing?s=report');
  else
    perform private.notify_role('project_manager', pr.section, null, 'report.pending', 'تقرير ختامي بانتظار اعتمادك', pr.name,
                                '/projects/' || pr.id || '/closing?s=report');
  end if;
  perform private.write_audit('report.submit', 'project_reports', p_project::text,
    jsonb_build_object('project', pr.name), null, pr.section);
end $$;

create function public.decide_report(p_project uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projects; r public.project_reports;
begin
  select * into r from public.project_reports where project_id = p_project for update;
  if not found or r.status <> 'submitted' then
    raise exception 'التقرير ليس بانتظار الاعتماد' using errcode = 'check_violation';
  end if;
  if not private.can_decide_report(p_project) then
    raise exception 'يعتمد التقرير قائد المرحلة، ولا يعتمد أحد تقريره' using errcode = 'insufficient_privilege';
  end if;
  if not coalesce(p_approve, false) and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'اكتب سبب الإعادة' using errcode = 'check_violation';
  end if;
  select * into pr from public.projects where id = p_project;
  update public.project_reports set status = case when p_approve then 'approved' else 'returned' end,
         decided_by = private.effective_uid(), decided_at = now(),
         decision_note = nullif(left(btrim(coalesce(p_note, '')), 1000), ''), updated_at = now()
   where project_id = p_project;
  if p_approve then
    perform private.fire_event(p_project, 'report.approved');
  end if;
  perform private.notify(r.submitted_by, case when p_approve then 'report.approved' else 'report.returned' end,
                         case when p_approve then 'اعتُمد التقرير الختامي' else 'أُعيد التقرير الختامي بملاحظات' end,
                         pr.name, '/projects/' || pr.id || '/closing?s=report')
   where r.submitted_by is distinct from private.effective_uid();
  perform private.write_audit(case when p_approve then 'report.approve' else 'report.return' end, 'project_reports', p_project::text,
    jsonb_build_object('project', pr.name), nullif(btrim(coalesce(p_note, '')), ''), pr.section);
end $$;

-- أرقام التقرير، محسوبة من صفحات المشروع
create function public.project_report_stats(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pr public.projects; v jsonb;
begin
  select * into pr from public.projects where id = p_project;
  if not found or not private.can_view_project(p_project) then
    raise exception 'لا صلاحية' using errcode = 'insufficient_privilege';
  end if;
  select jsonb_build_object(
    'participants', (select count(*) from public.participants where project_id = p_project and status = 'active'),
    'target', pr.target_count,
    'meetings', (select count(*) from public.meetings where project_id = p_project),
    'held', (select count(*) from public.meetings where project_id = p_project and held_at is not null),
    'attendance', (select round(100.0 * count(*) filter (where state <> 'absent') / nullif(count(*), 0))
                     from public.attendance where project_id = p_project),
    'planned', (select coalesce(sum(planned), 0) from public.budget_lines where project_id = p_project),
    'spent', (select coalesce(sum(total), 0) from public.invoices where project_id = p_project and status = 'approved'),
    'team', (select count(distinct user_id) from public.team_members where project_id = p_project),
    'committees', coalesce(cardinality(pr.active_committees), 0),
    'decisions', (select count(*) from public.meeting_items where project_id = p_project and kind = 'decision'),
    'changes', (select count(*) from public.project_changes where project_id = p_project and status in ('approved', 'recorded')),
    'media', (select count(*) from public.media_items where project_id = p_project),
    'recommendations', (select coalesce(jsonb_agg(jsonb_build_object('body', body, 'category', category) order by created_at), '[]')
                          from public.meeting_items where project_id = p_project and kind = 'recommendation')
  ) into v;
  return v;
end $$;

-- ---------------------------------------------------------------------
alter table public.project_evaluations enable row level security;
alter table public.project_team_ratings enable row level security;
alter table public.project_reports enable row level security;
alter table public.feedback_forms enable row level security;
alter table public.feedback_responses enable row level security;
create policy feedback_forms_read on public.feedback_forms for select to authenticated
  using (private.can_edit_project(project_id));
create policy feedback_responses_read on public.feedback_responses for select to authenticated
  using (private.can_edit_project(project_id));
create policy project_evaluations_read on public.project_evaluations for select to authenticated
  using (private.can_view_project(project_id));
create policy project_reports_read on public.project_reports for select to authenticated
  using (private.can_view_project(project_id));
-- تقييم المشرفين لا يراه أعضاء الفريق: يراه من يدير المشروع ومن فوقه، وصاحب التقييم لا يرى تقييمه هنا
create policy project_team_ratings_read on public.project_team_ratings for select to authenticated
  using (private.can_edit_project(project_id));
revoke all on public.project_evaluations, public.project_team_ratings, public.project_reports,
              public.feedback_forms, public.feedback_responses from anon;
grant select on public.project_evaluations, public.project_team_ratings, public.project_reports,
               public.feedback_forms, public.feedback_responses to authenticated;

revoke execute on function private.closing_editor(uuid) from public, anon, authenticated;
revoke execute on function private.report_locked(uuid) from public, anon;
revoke execute on function private.can_decide_report(uuid) from public, anon;
revoke execute on function private.team_users(uuid) from public, anon, authenticated;
revoke execute on function private.clean_lines(text[]) from public, anon;
revoke execute on function private.feedback_questions(text, public.section) from public, anon;
revoke execute on function private.feedback_summary(uuid) from public, anon, authenticated;
grant execute on function private.can_decide_report(uuid) to authenticated;

revoke execute on function public.save_evaluation(uuid, jsonb, text) from public, anon;
revoke execute on function public.open_feedback(uuid) from public, anon;
revoke execute on function public.close_feedback(uuid) from public, anon;
revoke execute on function public.feedback_form(text) from public;
revoke execute on function public.submit_feedback(text, int[], text) from public;
revoke execute on function public.rate_team_member(uuid, uuid, text, text) from public, anon;
revoke execute on function public.complete_evaluation(uuid) from public, anon;
revoke execute on function public.reopen_evaluation(uuid) from public, anon;
revoke execute on function public.save_report(uuid, text[], text[], text) from public, anon;
revoke execute on function public.submit_report(uuid) from public, anon;
revoke execute on function public.decide_report(uuid, boolean, text) from public, anon;
revoke execute on function public.project_report_stats(uuid) from public, anon;
grant execute on function public.save_evaluation(uuid, jsonb, text) to authenticated;
grant execute on function public.open_feedback(uuid) to authenticated;
grant execute on function public.close_feedback(uuid) to authenticated;
grant execute on function public.feedback_form(text) to anon, authenticated;
grant execute on function public.submit_feedback(text, int[], text) to anon, authenticated;
grant execute on function public.rate_team_member(uuid, uuid, text, text) to authenticated;
grant execute on function public.complete_evaluation(uuid) to authenticated;
grant execute on function public.reopen_evaluation(uuid) to authenticated;
grant execute on function public.save_report(uuid, text[], text[], text) to authenticated;
grant execute on function public.submit_report(uuid) to authenticated;
grant execute on function public.decide_report(uuid, boolean, text) to authenticated;
grant execute on function public.project_report_stats(uuid) to authenticated;
