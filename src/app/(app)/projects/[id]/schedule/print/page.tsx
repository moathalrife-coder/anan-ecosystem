import type { Metadata } from "next";
import Link from "next/link";
import { getProject } from "@/lib/data/projects";
import { getSchedule } from "@/lib/data/schedule";
import { PrintHeader } from "@/components/export/PrintFrame";
import { ExportButton } from "@/components/export/ExportButton";
import { Icon } from "@/components/ui/Icon";
import { buttonClass } from "@/components/ui/Button";
import { formatDate } from "@/lib/format";
import { committeeOf, type Committee } from "@/lib/team";
import { dayName, durTxt, fmtTime, type Meeting, type Window } from "@/lib/schedule";

export const metadata: Metadata = { title: "تصدير الجدول" };

export default async function SchedulePrint({ params, searchParams }: PageProps<"/projects/[id]/schedule/print">) {
  const { id } = await params;
  const sp = await searchParams;
  const team = sp.v !== "public";
  const [project, data] = await Promise.all([getProject(id), getSchedule(id)]);
  const p = project!;
  const { schedule, meetings, segments, types } = data;
  const typeOf = Object.fromEntries(types.map((t) => [t.id, t]));
  const only = typeof sp.m === "string" ? meetings.find((m) => m.id === sp.m) : undefined;
  const list = only ? [only] : meetings;
  const segsOf = (m: Meeting) => segments.filter((s) => s.meeting_id === (m.own_program ? m.id : null));
  const title = `${only ? `برنامج اللقاء ${meetings.indexOf(only) + 1}` : "جدول اللقاءات"} · ${p.name}`;

  const program = (m: Meeting) => {
    const w: Window = m;
    const segs = segsOf(m);
    const fromOf = (i: number) => w.start_min + segs.slice(0, i).reduce((a, x) => a + x.duration_min, 0);
    return (
      <table className="w-full border-collapse text-[13px]">
        <tbody>
          {team && w.prep_min > 0 && (
            <tr className="text-muted text-[13px] border-b-2 border-navy">
              <td className="p-2 w-[130px]">{fmtTime(w.start_min - w.prep_min)} – {fmtTime(w.start_min)}</td>
              <td className="p-2">الإعداد (للفريق)</td>
              <td className="p-2" />
            </tr>
          )}
          {segs.map((s, i) => {
            const from = fromOf(i);
            const t = from + s.duration_min;
            const ty = s.type_id ? typeOf[s.type_id] : null;
            return (
              <tr key={i} className="border-t border-line">
                <td className="p-2 w-[130px] font-semibold">{fmtTime(from)} – {fmtTime(t)}</td>
                <td className="p-2">
                  <span className="inline-block w-2 h-2 rounded-full me-2 align-middle" style={{ background: ty?.color ?? "#bdcce5" }} />
                  {s.title}
                  {team && s.note ? <span className="text-muted"> · {s.note}</span> : null}
                </td>
                <td className="p-2 text-muted whitespace-nowrap">
                  {team ? committeeOf(s.committee as Committee | null) : durTxt(s.duration_min)}
                </td>
              </tr>
            );
          })}
          {team && w.close_min > 0 && (
            <tr className="bg-surface-2 text-muted border-t border-line">
              <td className="p-2">{fmtTime(w.end_min)} – {fmtTime(w.end_min + w.close_min)}</td>
              <td className="p-2">الإغلاق (للفريق)</td>
              <td className="p-2" />
            </tr>
          )}
        </tbody>
      </table>
    );
  };

  return (
    <>
      <div className="no-print rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-wrap items-center gap-3">
        <Link href={`/projects/${id}/schedule`} className={buttonClass("ghost")}>
          <Icon name="back" size={18} />
          رجوع للجدول
        </Link>
        <span className="flex-1 min-w-[180px] text-[14px] text-muted">
          {team ? "نسخة الفريق: فيها وقت الإعداد والإغلاق واللجان." : "نسخة المشاركين وأولياء الأمور: البرنامج الرئيسي فقط."}
        </span>
        <ExportButton />
      </div>
      <PrintHeader title={title} />
      <section className="print-flat rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-4">
        <h2 className="m-0 font-display font-semibold text-[18px] text-navy">{title}</h2>
        {list.length === 0 && <p className="m-0 text-muted">لا لقاءات بعد.</p>}
        {list.map((m) => (
          <div key={m.id} className="flex flex-col gap-2 break-inside-avoid">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-orange pb-1">
              <span className="font-semibold text-[15px]">
                اللقاء {meetings.indexOf(m) + 1}: {dayName(m.meeting_date)} {formatDate(m.meeting_date)}
              </span>
              <span className="text-[13px] text-muted">
                {fmtTime(m.start_min)} – {fmtTime(m.end_min)} · {m.place ?? schedule.base_place ?? "مقر اللقاءات"}
              </span>
            </div>
            {program(m)}
          </div>
        ))}
      </section>
    </>
  );
}
