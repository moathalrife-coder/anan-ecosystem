-- =====================================================================
-- منظومة عنان — v0.32.0: شكر صاحب الفكرة
-- 1) اسم من أضاف العنصر يظهر في المكتبات (الأنشطة، المستشارين، المطاعم)
--    وفي التوصيات، ومعه زر «شكراً» يضغطه من استفاد.
-- 2) كل شخص يشكر العنصر مرة واحدة، ولا يشكر نفسه، ويصل لصاحب الفكرة إشعار.
-- =====================================================================

create table public.thanks (
  target_kind text not null check (target_kind in ('library', 'rec')),
  target_id   uuid not null,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (target_kind, target_id, user_id)
);
create index thanks_target_idx on public.thanks (target_kind, target_id);

-- صاحب العنصر، إن كان المستخدم يراه (المكتبات للجميع داخلياً، والتوصيات حسب القسم)
create function private.thanks_owner(p_kind text, p_target uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  if not private.is_internal() then return null; end if;
  if p_kind = 'library' then
    select e.created_by into v from public.library_entries e where e.id = p_target and e.active;
  elsif p_kind = 'rec' then
    select n.created_by into v from public.knowledge_notes n
     where n.id = p_target and private.in_section(n.section);
    if v is null then
      select i.created_by into v from public.meeting_items i
        join public.projects p on p.id = i.project_id
       where i.id = p_target and i.kind = 'recommendation' and i.to_knowledge and private.in_section(p.section);
    end if;
  end if;
  return v;
end $$;

-- شكراً: مرة واحدة لكل شخص، وتُرجع عدد الشكر بعدها
create function public.give_thanks(p_kind text, p_target uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_me uuid := private.effective_uid(); v_title text; v_href text; v_new int;
begin
  v_owner := private.thanks_owner(p_kind, p_target);
  if v_owner is null then
    raise exception 'العنصر غير موجود' using errcode = 'check_violation';
  end if;
  if v_owner = v_me then
    raise exception 'هذه فكرتك، الشكر من غيرك' using errcode = 'check_violation';
  end if;
  insert into public.thanks (target_kind, target_id, user_id) values (p_kind, p_target, v_me)
  on conflict do nothing;
  get diagnostics v_new = row_count;
  if v_new > 0 then
    if p_kind = 'library' then
      select e.title into v_title from public.library_entries e where e.id = p_target;
      v_href := '/knowledge?s=libs';
    else
      select coalesce((select n.body from public.knowledge_notes n where n.id = p_target),
                      (select i.body from public.meeting_items i where i.id = p_target)) into v_title;
      v_href := '/knowledge';
    end if;
    perform private.notify(v_owner, 'thanks.received',
      (select pf.full_name from public.profiles pf where pf.id = v_me) || ' يشكرك على فكرتك',
      left(v_title, 120), v_href);
  end if;
  return (select count(*)::int from public.thanks t where t.target_kind = p_kind and t.target_id = p_target);
end $$;

-- عدد الشكر لكل عنصر، وهل شكرته أنا
create function public.thanks_summary(p_kind text, p_ids uuid[])
returns table (target_id uuid, n int, mine boolean)
language sql stable security definer set search_path = '' as $$
  select t.target_id, count(*)::int, bool_or(t.user_id = private.effective_uid())
    from public.thanks t
   where private.is_internal() and t.target_kind = p_kind and t.target_id = any (p_ids)
     and private.thanks_owner(p_kind, t.target_id) is not null
   group by t.target_id
$$;

-- التوصيات: اسم كاتب توصية المحضر أيضاً (كان فارغاً)
create or replace function public.knowledge_recs()
returns table (id uuid, source text, section public.section, stage_level public.stage_level, category text, body text,
               context text, project_id uuid, project_name text, meeting_title text, author text, created_at timestamptz,
               uses int, mine boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.source, r.section, r.stage_level, r.category, r.body, r.context, r.project_id, r.project_name, r.meeting_title,
         r.author, r.created_at, (select count(*)::int from public.knowledge_uses u where u.rec_id = r.id), r.mine
    from (
      select i.id, 'meeting'::text source, p.section, p.stage_level, i.category, i.body, null::text context,
             p.id project_id, p.name project_name, m.title meeting_title, pi.full_name author, i.created_at,
             i.created_by = private.effective_uid() mine
        from public.meeting_items i
        join public.team_meetings m on m.id = i.meeting_id
        join public.projects p on p.id = i.project_id
        left join public.profiles pi on pi.id = i.created_by
       where i.kind = 'recommendation' and i.to_knowledge
      union all
      select n.id, 'note', n.section, n.stage_level, n.category, n.body, n.context, null, null, null, pf.full_name, n.created_at,
             n.created_by = private.effective_uid()
        from public.knowledge_notes n left join public.profiles pf on pf.id = n.created_by
    ) r
   where private.is_internal() and private.in_section(r.section)
   order by 13 desc, r.created_at desc
   limit 2000
$$;

alter table public.thanks enable row level security;
revoke all on public.thanks from anon, authenticated;

revoke execute on function private.thanks_owner(text, uuid) from public, anon;
grant execute on function private.thanks_owner(text, uuid) to authenticated;
revoke execute on function public.give_thanks(text, uuid) from public, anon;
revoke execute on function public.thanks_summary(text, uuid[]) from public, anon;
grant execute on function public.give_thanks(text, uuid) to authenticated;
grant execute on function public.thanks_summary(text, uuid[]) to authenticated;
