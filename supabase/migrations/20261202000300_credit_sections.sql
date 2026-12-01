-- =====================================================================
-- منظومة عنان — v0.34.0: اسم صاحب الفكرة لقسمه فقط
-- كل قسم يرى أسماء أصحاب الأفكار من قسمه. فكرة القسم الآخر تظهر
-- «من قسم البنين» أو «من قسم البنات» بلا اسم، والشكر يصل لصاحبه عادي.
-- من له دور في كل الأقسام (مثل مدير المشاريع) يرى الكل ويراه الكل.
-- =====================================================================

-- هل يجمع الشخصين قسم واحد على الأقل
create function private.shares_section(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ra, public.user_roles rb
     where ra.user_id = a and rb.user_id = b
       and (ra.section is null or rb.section is null or ra.section = rb.section))
$$;

-- قسم الشخص بالكلام: «قسم البنين» أو «قسم البنات» أو «فريق عنان»
create function private.section_label(u uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when bool_and(ur.section = 'boys') then 'قسم البنين'
    when bool_and(ur.section = 'girls') then 'قسم البنات'
    else 'فريق عنان' end
    from public.user_roles ur where ur.user_id = u
$$;

-- صاحب كل عنصر في المكتبات: اسمه لقسمه، وقسمه فقط لغيرهم
create function public.library_credits(p_ids uuid[])
returns table (id uuid, name text, section_label text)
language sql stable security definer set search_path = '' as $$
  select e.id,
         case when e.created_by = private.effective_uid() or private.shares_section(private.effective_uid(), e.created_by)
              then pf.full_name end,
         coalesce(private.section_label(e.created_by), 'فريق عنان')
    from public.library_entries e
    join public.profiles pf on pf.id = e.created_by
   where private.is_internal() and e.active and e.id = any (p_ids)
$$;

-- إشعار الشكر: اسم من شكرك إذا كان من قسمك، وإلا قسمه فقط
create or replace function public.give_thanks(p_kind text, p_target uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_me uuid := private.effective_uid(); v_title text; v_href text; v_new int; v_who text;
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
    if private.shares_section(v_owner, v_me) then
      select pf.full_name into v_who from public.profiles pf where pf.id = v_me;
    else
      v_who := 'أحد من ' || coalesce(private.section_label(v_me), 'فريق عنان');
    end if;
    perform private.notify(v_owner, 'thanks.received', v_who || ' يشكرك على فكرتك', left(v_title, 120), v_href);
  end if;
  return (select count(*)::int from public.thanks t where t.target_kind = p_kind and t.target_id = p_target);
end $$;

revoke execute on function private.shares_section(uuid, uuid) from public, anon;
revoke execute on function private.section_label(uuid) from public, anon;
grant execute on function private.shares_section(uuid, uuid) to authenticated;
grant execute on function private.section_label(uuid) to authenticated;
revoke execute on function public.library_credits(uuid[]) from public, anon;
grant execute on function public.library_credits(uuid[]) to authenticated;
