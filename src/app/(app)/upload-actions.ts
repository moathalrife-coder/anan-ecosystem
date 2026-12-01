"use server";

import { createClient } from "@/lib/supabase/server";
import { newPath, validPrefix } from "@/lib/files";

const MAX = 60 * 1024 * 1024;

/**
 * توقيع رفع مباشر من المتصفح للتخزين (للملفات الكبيرة). قواعد التخزين نفسها
 * تتحقق أن المستخدم يملك الرفع في هذا المجلد قبل التوقيع.
 */
export async function signUpload(prefix: string, name: string, size: number): Promise<{ path: string; url: string } | { error: string }> {
  if (!validPrefix(prefix) || !name || !(size > 0)) return { error: "طلب رفع غير صالح" };
  if (size > MAX) return { error: `«${name.slice(0, 60)}» أكبر من 60 ميغابايت` };
  const supabase = await createClient();
  const path = newPath(prefix, name);
  const { data, error } = await supabase.storage.from("project-files").createSignedUploadUrl(path);
  if (error || !data) return { error: "لا تملك رفع ملفات هنا" };
  return { path, url: data.signedUrl };
}
