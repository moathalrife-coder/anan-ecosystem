import "server-only";
import { createClient } from "@/lib/supabase/server";
import { minLabel, type CalItem } from "@/lib/calendar";
import type { Section } from "@/lib/roles";

type P = { name: string; section: Section; status: string } | null;

const riyadh = (iso: string) => {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(d);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const h = Number(parts.find((x) => x.type === "hour")?.value ?? 0);
  const m = Number(parts.find((x) => x.type === "minute")?.value ?? 0);
  return { day, min: h * 60 + m };
};

/** كل ما في التقويم العام لشهر واحد، بصلاحيات القراءة المعتادة */
export async function getCalendar(from: string, to: string): Promise<CalItem[]> {
  const supabase = await createClient();
  // اجتماعات الفريق بتوقيت الرياض: نوسّع النطاق يوماً من كل جهة ثم نصفّي
  const fromTs = new Date(`${from}T00:00:00+03:00`).toISOString();
  const toTs = new Date(`${to}T23:59:59+03:00`).toISOString();
  const [meetings, team, projects, events, terms] = await Promise.all([
    supabase.from("meetings").select("id, project_id, meeting_date, start_min, end_min, project:projects(name, section, status)")
      .gte("meeting_date", from).lte("meeting_date", to).order("meeting_date").order("start_min"),
    supabase.from("team_meetings").select("id, project_id, title, starts_at, status, project:projects(name, section, status)")
      .gte("starts_at", fromTs).lte("starts_at", toTs).neq("status", "cancelled").order("starts_at"),
    supabase.from("projects").select("id, name, section, status, starts_on, ends_on")
      .in("status", ["active", "closed", "archived"]).or(`and(starts_on.gte.${from},starts_on.lte.${to}),and(ends_on.gte.${from},ends_on.lte.${to})`),
    supabase.from("calendar_events").select("id, title, kind, start_date, end_date").lte("start_date", to).gte("end_date", from),
    supabase.from("academic_terms").select("id, name, year_label, start_date, end_date").lte("start_date", to).gte("end_date", from),
  ]);

  const out: CalItem[] = [];
  for (const m of (meetings.data ?? []) as unknown as { id: string; project_id: string; meeting_date: string; start_min: number; end_min: number; project: P }[]) {
    if (m.project?.status === "cancelled") continue;
    out.push({
      id: `m-${m.id}`, kind: "meeting", date: m.meeting_date, endDate: null, title: `لقاء ${m.project?.name ?? ""}`,
      time: `${minLabel(m.start_min)} – ${minLabel(m.end_min)}`, min: m.start_min, projectId: m.project_id, projectName: m.project?.name ?? null,
      section: m.project?.section ?? null, href: `/projects/${m.project_id}/schedule`,
    });
  }
  for (const t of (team.data ?? []) as unknown as { id: string; project_id: string; title: string; starts_at: string; project: P }[]) {
    const r = riyadh(t.starts_at);
    out.push({
      id: `t-${t.id}`, kind: "team", date: r.day, endDate: null, title: t.title, time: minLabel(r.min), min: r.min,
      projectId: t.project_id, projectName: t.project?.name ?? null, section: t.project?.section ?? null,
      href: `/projects/${t.project_id}/meetings`,
    });
  }
  for (const p of (projects.data ?? []) as { id: string; name: string; section: Section; starts_on: string | null; ends_on: string | null }[]) {
    if (p.starts_on && p.starts_on >= from && p.starts_on <= to)
      out.push({ id: `s-${p.id}`, kind: "start", date: p.starts_on, endDate: null, title: `بداية ${p.name}`, time: null, min: null,
        projectId: p.id, projectName: p.name, section: p.section, href: `/projects/${p.id}` });
    if (p.ends_on && p.ends_on >= from && p.ends_on <= to)
      out.push({ id: `e-${p.id}`, kind: "end", date: p.ends_on, endDate: null, title: `نهاية ${p.name}`, time: null, min: null,
        projectId: p.id, projectName: p.name, section: p.section, href: `/projects/${p.id}` });
  }
  for (const e of (events.data ?? []) as { id: string; title: string; kind: CalItem["kind"]; start_date: string; end_date: string }[]) {
    out.push({ id: `c-${e.id}`, kind: e.kind, date: e.start_date, endDate: e.end_date > e.start_date ? e.end_date : null,
      title: e.title, time: null, min: null, projectId: null, projectName: null, section: null, href: null });
  }
  for (const t of (terms.data ?? []) as { id: string; name: string; year_label: string; start_date: string; end_date: string }[]) {
    if (t.start_date >= from) out.push({ id: `ts-${t.id}`, kind: "term", date: t.start_date, endDate: null, title: `بداية ${t.name}`,
      time: null, min: null, projectId: null, projectName: null, section: null, href: null });
    if (t.end_date <= to) out.push({ id: `te-${t.id}`, kind: "term", date: t.end_date, endDate: null, title: `نهاية ${t.name}`,
      time: null, min: null, projectId: null, projectName: null, section: null, href: null });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.min ?? -1) - (b.min ?? -1));
}
