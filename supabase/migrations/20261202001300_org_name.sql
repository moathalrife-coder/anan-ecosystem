-- اسم المؤسسة الجديد: «عنان | ملتقى آمن للشباب»
alter table public.organization alter column name set default 'عنان | ملتقى آمن للشباب';
update public.organization set name = 'عنان | ملتقى آمن للشباب' where name = 'مؤسسة عنان التربوية';
