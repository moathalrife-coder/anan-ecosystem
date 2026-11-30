-- مرحلة المهمة: تُختم بمرحلة المشروع عند إنشائها، لتعرض اللوحة الميدانية مهام مرحلة التنفيذ فقط.
alter table public.tasks add column phase smallint check (phase between 1 and 6);
update public.tasks t set phase = p.current_phase from public.projects p where p.id = t.project_id;

create function private.task_phase() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.phase is null then
    select current_phase into new.phase from public.projects where id = new.project_id;
  end if;
  return new;
end $$;
create trigger tasks_phase before insert on public.tasks
  for each row execute function private.task_phase();
revoke execute on function private.task_phase() from public, anon, authenticated;
