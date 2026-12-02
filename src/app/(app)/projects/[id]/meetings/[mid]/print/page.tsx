import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProject } from "@/lib/data/projects";
import { getTeamMeetings } from "@/lib/data/meetings";
import { PrintHeader } from "@/components/export/PrintFrame";
import { ExportButton } from "@/components/export/ExportButton";
import { Icon } from "@/components/ui/Icon";
import { buttonClass } from "@/components/ui/Button";
import { formatDate } from "@/lib/format";
import { committeeOf, OUTPUT_LABEL } from "@/lib/team";
import { ATTENDANCE, KIND_LABEL, timeOf } from "@/lib/meetings";

export const metadata: Metadata = { title: "محضر اجتماع" };

export default async function MinutesPrint({ params }: PageProps<"/projects/[id]/meetings/[mid]/print">) {
  const { id, mid } = await params;
  const [project, list] = await Promise.all([getProject(id), getTeamMeetings(id, /^[0-9a-f-]{36}$/i.test(mid) ? mid : undefined)]);
  const m = list.find((x) => x.id === mid);
  if (!m) notFound();
  const decisions = m.items.filter((i) => i.kind === "decision");
  const recs = m.items.filter((i) => i.kind === "recommendation");
  const by = (k: string) => m.invitees.filter((i) => i.attendance === k).map((i) => i.name);
  const title = `محضر: ${m.title}`;
  return (
    <>
      <div className="no-print rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-wrap items-center gap-3">
        <Link href={`/projects/${id}/meetings?m=${m.id}`} className={buttonClass("ghost")}><Icon name="back" size={18} />رجوع للاجتماع</Link>
        <span className="flex-1 min-w-[180px] text-[14px] text-muted">{m.status === "closed" ? "المحضر مغلق. للحفظ: «تصدير» ثم «حفظ بصيغة PDF»." : "المحضر لم يُغلق بعد."}</span>
        <ExportButton />
      </div>
      <PrintHeader title={title} />
      <section className="print-flat rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-5 flex flex-col gap-4 text-[15px]">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 font-display font-semibold text-[20px]">{m.title}</h2>
          <span className="text-muted">
            {[project?.name, m.kind === "committee" ? committeeOf(m.committee) : KIND_LABEL[m.kind], `${formatDate(m.starts_at)} · ${timeOf(m.starts_at)}`,
              m.remote ? "عن بعد" : m.place ?? "حضوري"].filter(Boolean).join(" · ")}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-[16px] font-semibold border-b-2 border-orange pb-1">الحضور</h3>
          {ATTENDANCE.map((a) => by(a.key).length ? <p key={a.key} className="m-0"><b>{a.label}:</b> {by(a.key).join("، ")}</p> : null)}
        </div>
        {m.agenda.length > 0 && (
          <div className="flex flex-col gap-1">
            <h3 className="m-0 text-[16px] font-semibold border-b-2 border-orange pb-1">البنود</h3>
            <ol className="m-0 ps-5">{m.agenda.map((a, i) => <li key={i}>{a}</li>)}</ol>
          </div>
        )}
        {m.notes && (
          <div className="flex flex-col gap-1">
            <h3 className="m-0 text-[16px] font-semibold border-b-2 border-orange pb-1">الملخص</h3>
            <p className="m-0 whitespace-pre-line">{m.notes}</p>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-[16px] font-semibold border-b-2 border-orange pb-1">القرارات</h3>
          {decisions.length === 0 ? <p className="m-0 text-muted">لا قرارات.</p> : (
            <table className="w-full border-collapse text-[14px]">
              <thead><tr className="text-muted text-start border-b-2 border-navy"><th className="p-2 text-start font-bold">القرار</th><th className="p-2 text-start font-bold">المسؤول</th><th className="p-2 text-start font-bold">الموعد</th><th className="p-2 text-start font-bold">المخرج</th></tr></thead>
              <tbody>
                {decisions.map((d) => (
                  <tr key={d.id} className="border-t border-line">
                    <td className="p-2">{d.body}</td>
                    <td className="p-2">{d.task?.assignee ?? "—"}</td>
                    <td className="p-2 whitespace-nowrap">{d.task?.due_on ? formatDate(d.task.due_on) : "—"}</td>
                    <td className="p-2">{d.task?.outputs.map((o) => OUTPUT_LABEL[o.type]).join(" + ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {recs.length > 0 && (
          <div className="flex flex-col gap-1">
            <h3 className="m-0 text-[16px] font-semibold border-b-2 border-orange pb-1">التوصيات</h3>
            <ul className="m-0 ps-5">{recs.map((r) => <li key={r.id}>{r.body}{r.category ? ` (${r.category})` : ""}</li>)}</ul>
          </div>
        )}
      </section>
    </>
  );
}
