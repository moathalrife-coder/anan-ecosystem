import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * ملف مرفوع مع النموذج: إما ملف صغير وصل مع الطلب نفسه، وإما ملف كبير رفعه
 * المتصفح مباشرة للتخزين (stageLarge) ووصل مساره فقط.
 */
export type Staged = { staged: true; path: string; name: string; size: number; type: string };
export type AnyFile = File | Staged;

export const isStaged = (f: AnyFile): f is Staged => !(f instanceof File);
export const safeName = (n: string) => n.replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(-80);

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** المجلدات المسموح الرفع المباشر إليها (القاعدة تتحقق من الصلاحية عند التوقيع) */
export const UPLOAD_PREFIXES = [
  new RegExp(`^projects/${UUID}/(requirements/${UUID}|tasks/${UUID}|designs/${UUID}|media|marketing|invoices)$`),
  new RegExp(`^(docs|proposals|people)/${UUID}$`),
  /^custody$/,
];
export const validPrefix = (p: string) => UPLOAD_PREFIXES.some((r) => r.test(p));

/** المسار النهائي لملف جديد داخل مجلده */
export function newPath(prefix: string, name: string) {
  return prefix === "custody" ? `custody/${crypto.randomUUID()}/${safeName(name)}` : `${prefix}/${crypto.randomUUID()}-${safeName(name)}`;
}

function parseStaged(v: FormDataEntryValue): Staged | null {
  if (typeof v !== "string") return null;
  try {
    const o = JSON.parse(v) as Partial<Staged>;
    if (typeof o.path !== "string" || typeof o.name !== "string" || typeof o.size !== "number") return null;
    return { staged: true, path: o.path, name: o.name.slice(0, 200), size: o.size, type: typeof o.type === "string" ? o.type : "" };
  } catch {
    return null;
  }
}

/** كل ملفات الحقل، الصغيرة والمرفوعة مباشرة */
export function filesOf(fd: FormData, key: string): AnyFile[] {
  const small = fd.getAll(key).filter((f): f is File => f instanceof File && f.size > 0);
  const big = fd.getAll(`${key}__staged`).map(parseStaged).filter((x): x is Staged => !!x);
  return [...small, ...big];
}
export const fileOf = (fd: FormData, key = "file"): AnyFile | null => filesOf(fd, key)[0] ?? null;

/**
 * يضع الملف في مجلده ويعيد مساره. الملف المرفوع مباشرة لا يُرفع مرة ثانية،
 * ويُقبل فقط إن كان داخل المجلد المتوقع لهذا الطلب.
 */
export async function putFile(supabase: SupabaseClient, f: AnyFile, prefix: string): Promise<string | null> {
  if (isStaged(f)) {
    const rest = f.path.startsWith(`${prefix}/`) ? f.path.slice(prefix.length + 1) : null;
    const ok = rest !== null && (prefix === "custody" ? new RegExp(`^${UUID}/[^/]+$`).test(rest) : /^[^/]+$/.test(rest));
    return ok ? f.path : null;
  }
  const path = newPath(prefix, f.name);
  const up = await supabase.storage.from("project-files").upload(path, f, { contentType: f.type || undefined });
  return up.error ? null : path;
}
