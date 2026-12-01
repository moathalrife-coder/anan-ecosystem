import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type DocKind = "national_id" | "passport" | "other";
export type SensitiveDoc = { kind: DocKind; path: string; name: string; at: string; url: string | null };
export type Sensitive = {
  national_id: string | null;
  iban: string | null;
  passport: string | null;
  birth_date: string | null;
  docs: SensitiveDoc[];
  updated_at: string | null;
};

export const EMPTY_SENSITIVE: Sensitive = { national_id: null, iban: null, passport: null, birth_date: null, docs: [], updated_at: null };

/**
 * البيانات الحساسة لشخص (مفكوكة التشفير في القاعدة). القاعدة ترفض من لا يحق له،
 * وتسجّل الفتح إن لم يكن صاحبها. روابط الوثائق مؤقتة (10 دقائق).
 */
export async function readSensitive(supabase: SupabaseClient, userId: string): Promise<Sensitive | null> {
  const { data, error } = await supabase.rpc("sensitive_of", { p_user: userId });
  if (error) return null;
  const row = (data as (Omit<Sensitive, "docs"> & { docs: Omit<SensitiveDoc, "url">[] })[] | null)?.[0];
  if (!row) return EMPTY_SENSITIVE;
  const docs = row.docs ?? [];
  const signed = docs.length
    ? (await supabase.storage.from("project-files").createSignedUrls(docs.map((d) => d.path), 600)).data ?? []
    : [];
  return {
    ...row,
    docs: docs.map((d) => ({ ...d, url: signed.find((s) => s.path === d.path)?.signedUrl ?? null })),
  };
}

export type SensitiveStatus = { user_id: string; filled: number; docs: number };

/** من عبّأ بياناته (بلا قيم) لمن يحق له العرض */
export async function getSensitiveStatus(supabase: SupabaseClient): Promise<SensitiveStatus[]> {
  const { data } = await supabase.rpc("sensitive_status");
  return (data as SensitiveStatus[] | null) ?? [];
}
