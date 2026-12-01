"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { browserClient } from "@/lib/supabase/browser";

/** جداول المشروع التي تحدّث الصفحة حين تتغير (يصل منها ما يحق لك رؤيته فقط) */
const PROJECT_TABLES = [
  "tasks", "task_deliveries", "needs", "invoices", "committee_plan_items", "committee_plan_parts",
  "project_requirements", "phase_transitions", "attendance", "meeting_items", "tournament_matches", "design_requests", "media_items",
];

/**
 * التحديث اللحظي: يعيد تحميل بيانات الصفحة (دون فقد ما تكتبه) حين يصلك إشعار،
 * أو حين يتغير شيء في المشروع المفتوح. التحديثات المتقاربة تُجمع في تحديث واحد،
 * والصفحة المخفية تتحدث حين ترجع لها.
 */
export function Live({ userId, projectId }: { userId?: string; projectId?: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    const supabase = browserClient();
    if (!supabase || (!userId && !projectId)) return;
    const refresh = () => {
      if (document.visibilityState !== "visible") {
        pending.current = true;
        return;
      }
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 700);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && pending.current) {
        pending.current = false;
        refresh();
      }
    };
    const channel = supabase.channel(projectId ? `live:project:${projectId}` : `live:user:${userId}`);
    if (userId) {
      channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, refresh);
    }
    if (projectId) {
      for (const table of PROJECT_TABLES) {
        channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `project_id=eq.${projectId}` }, refresh);
      }
    }
    // الاشتراك بعد تمرير جلسة المستخدم، وإلا يشترك كزائر فلا تصل التغييرات
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive || !data.session) return;
      await supabase.realtime.setAuth(data.session.access_token);
      if (alive) channel.subscribe();
    });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(channel);
    };
  }, [router, userId, projectId]);

  return null;
}
