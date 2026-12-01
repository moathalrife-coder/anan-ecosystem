-- =====================================================================
-- منظومة عنان — v0.36.0: الأساسي والاختياري في حقول خطط اللجان من الإعدادات
-- التصنيف الافتراضي في الكود (PLAN_CORE في src/lib/plans.ts). هذا الجدول يحفظ
-- التعديلات عليه فقط: كل صف يقول «هذا الحقل أساسي» أو «اختياري» بخلاف الافتراضي.
-- field_key = '__meeting' يعني حقل «اللقاء». العنوان أساسي دائماً ولا يُحفظ هنا.
-- =====================================================================

create table public.plan_field_rules (
  id          uuid primary key default gen_random_uuid(),
  committee   public.committee not null,
  part        text not null check (length(part) between 1 and 40),
  field_key   text not null check (length(field_key) between 1 and 40 and field_key <> 'title'),
  core        boolean not null,
  updated_at  timestamptz not null default now(),
  unique (committee, part, field_key)
);
create trigger plan_field_rules_touch before update on public.plan_field_rules
  for each row execute function private.touch_updated_at();
create trigger plan_field_rules_audit after insert or update or delete on public.plan_field_rules
  for each row execute function private.audit_settings_row();

alter table public.plan_field_rules enable row level security;
create policy plan_field_rules_read on public.plan_field_rules for select to authenticated using (private.is_internal());
create policy plan_field_rules_write on public.plan_field_rules for all to authenticated
  using (private.can_edit_templates()) with check (private.can_edit_templates());
revoke all on public.plan_field_rules from anon;
grant select, insert, update, delete on public.plan_field_rules to authenticated;
