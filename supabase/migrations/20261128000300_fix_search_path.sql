-- تثبيت search_path لدوال المحفزات البسيطة (تنبيه فحص الأمان في Supabase)
alter function private.audit_log_immutable() set search_path = '';
alter function private.projects_section_locked() set search_path = '';
alter function private.touch_updated_at() set search_path = '';
