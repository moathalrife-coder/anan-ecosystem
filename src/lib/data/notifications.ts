import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Notice = { id: string; title: string; body: string | null; href: string | null; created_at: string; read_at: string | null };

/** آخر إشعارات المستخدم (RLS: إشعاراته فقط) وعدد غير المقروء */
export async function getNotifications(): Promise<{ items: Notice[]; unread: number }> {
  const supabase = await createClient();
  const [list, count] = await Promise.all([
    supabase.from("notifications").select("id, title, body, href, created_at, read_at").order("created_at", { ascending: false }).limit(12),
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  return { items: (list.data ?? []) as Notice[], unread: count.count ?? 0 };
}
