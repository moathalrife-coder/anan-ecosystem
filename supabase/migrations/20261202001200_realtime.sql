-- =====================================================================
-- v0.43.0 — التحديث اللحظي
--
-- الصفحة المفتوحة تتحدث وحدها حين يصل لك إشعار، أو حين يتغير شيء في المشروع
-- المفتوح (المهام، الاحتياجات، الفواتير، الخطط، المتطلبات، الحضور…).
-- لا يصل التنبيه إلا بما يحق للمستخدم رؤيته: Realtime يطبّق قواعد RLS نفسها.
-- =====================================================================
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array[
    'notifications', 'tasks', 'task_deliveries', 'needs', 'invoices', 'committee_plan_items', 'committee_plan_parts',
    'project_requirements', 'phase_transitions', 'attendance', 'meeting_items', 'tournament_matches', 'design_requests', 'media_items'
  ] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
