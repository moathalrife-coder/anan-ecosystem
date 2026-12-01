import { signUpload } from "@/app/(app)/upload-actions";

/** ما فوق هذا الحجم يُرفع من المتصفح للتخزين مباشرة، لأن الطلب العادي يُرفض فوق ~4.5 ميغابايت على بعض الاستضافات */
export const DIRECT_LIMIT = 3 * 1024 * 1024;

/**
 * يرفع الملفات الكبيرة في النموذج مباشرة إلى مجلدها، ويستبدلها بمساراتها
 * (`<key>__staged`) قبل إرسال النموذج للخادم. يعيد رسالة خطأ أو null.
 */
export async function stageLarge(fd: FormData, prefix: string, keys: string[] = ["file"]): Promise<string | null> {
  for (const key of keys) {
    const all = fd.getAll(key);
    const big = all.filter((f): f is File => f instanceof File && f.size > DIRECT_LIMIT);
    if (!big.length) continue;
    fd.delete(key);
    for (const f of all) if (!(f instanceof File) || f.size <= DIRECT_LIMIT) fd.append(key, f);
    for (const f of big) {
      const s = await signUpload(prefix, f.name, f.size);
      if ("error" in s) return s.error;
      const res = await fetch(s.url, { method: "PUT", body: f, headers: { "content-type": f.type || "application/octet-stream", "x-upsert": "false" } })
        .catch(() => null);
      if (!res?.ok) return `تعذّر رفع «${f.name.slice(0, 60)}». تأكد من الاتصال وحاول مرة أخرى.`;
      fd.append(`${key}__staged`, JSON.stringify({ path: s.path, name: f.name, size: f.size, type: f.type }));
    }
  }
  return null;
}
