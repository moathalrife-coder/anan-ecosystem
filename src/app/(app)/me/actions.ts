"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import { fileOf, isStaged, putFile } from "@/lib/files";

export type Result = { ok: true } | { ok: false; error: string };

const schema = z.object({
  national_id: z.string().trim().max(20),
  iban: z.string().trim().max(40),
  passport: z.string().trim().max(20),
  birth_date: z.union([z.iso.date(), z.literal("")]),
});

/** رسالة القاعدة كما هي إن كانت من فحوصها (عربية)، وإلا رسالة عامة */
const dbMessage = (m: string | undefined, fallback: string) => (m && /[؀-ۿ]/.test(m) ? m : fallback);

/** صاحب الحساب يحفظ بياناته الحساسة (تُشفّر في القاعدة) */
export async function saveMySensitive(input: z.input<typeof schema>): Promise<Result> {
  const d = schema.safeParse(input);
  if (!d.success) return { ok: false, error: "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_sensitive", {
    p_national_id: d.data.national_id || null,
    p_iban: d.data.iban || null,
    p_passport: d.data.passport || null,
    p_birth_date: d.data.birth_date || null,
  });
  if (error) return { ok: false, error: dbMessage(error.message, "تعذّر الحفظ") };
  revalidatePath("/me");
  return { ok: true };
}

const KINDS = ["national_id", "passport", "other"] as const;
const TYPES = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;

/** صورة وثيقة (الهوية، الجواز، أخرى): صورة أو PDF */
export async function uploadMyDoc(fd: FormData): Promise<Result> {
  const kind = z.enum(KINDS).safeParse(fd.get("kind"));
  const f = fileOf(fd);
  if (!kind.success || !f) return { ok: false, error: "اختر نوع الوثيقة والملف" };
  if (!isStaged(f) && !TYPES.test(f.type)) return { ok: false, error: "الملف صورة أو PDF" };
  const user = await getCurrentUser();
  if (user.impersonating) return { ok: false, error: "يعبّئ بياناته صاحبها بحسابه" };
  const supabase = await createClient();
  const path = await putFile(supabase, f, `people/${user.id}`);
  if (!path) return { ok: false, error: "تعذّر رفع الملف" };
  const { error } = await supabase.rpc("add_sensitive_doc", { p_kind: kind.data, p_path: path, p_name: f.name });
  if (error) {
    await supabase.storage.from("project-files").remove([path]);
    return { ok: false, error: dbMessage(error.message, "تعذّر حفظ الوثيقة") };
  }
  revalidatePath("/me");
  return { ok: true };
}

export async function removeMyDoc(path: string): Promise<Result> {
  if (typeof path !== "string" || !path.startsWith("people/")) return { ok: false, error: "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_sensitive_doc", { p_path: path });
  if (error) return { ok: false, error: dbMessage(error.message, "تعذّر الحذف") };
  await supabase.storage.from("project-files").remove([path]);
  revalidatePath("/me");
  return { ok: true };
}
