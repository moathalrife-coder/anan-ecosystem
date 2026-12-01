import type { Metadata } from "next";
import { arCount } from "@/lib/marketing";
import Link from "next/link";
import { getProject } from "@/lib/data/projects";
import { getClosing } from "@/lib/data/closing";
import { getCurrentUser } from "@/lib/auth/session";
import { canEditProject } from "@/lib/proposals";
import { PrintHeader } from "@/components/export/PrintFrame";
import { ExportButton } from "@/components/export/ExportButton";
import { Icon } from "@/components/ui/Icon";
import { buttonClass } from "@/components/ui/Button";
import { formatDate } from "@/lib/format";
import { LEVELS, REPORT_STATUS, WHOS, WHO_LABEL, goalsFrom, pct, summarize } from "@/lib/closing";

export const metadata: Metadata = { title: "تصدير التقرير الختامي" };

export default async function ReportPrint({ params, searchParams }: PageProps<"/projects/[id]/closing/print">) {
  const { id } = await params;
  const sp = await searchParams;
  const parents = sp.v === "parents";
  const [user, project] = await Promise.all([getCurrentUser(), getProject(id)]);
  const p = project!;
  const d = await getClosing(id, canEditProject(user.id, user.assignments, p));
  const st = d.stats;
  const r = d.report;
  const ev = d.evaluation;
  const goals = goalsFrom(p.goals, ev?.goals ?? []);
  const scores = ev?.status === "complete" ? ev.scores : summarize(d.responses);
  const title = `${parents ? "ملخص البرنامج" : "التقرير الختامي"} · ${p.name}`;
  const nums: [string, string][] = st ? [
    ["المشاركون", `${st.participants}${st.target ? ` من ${st.target}` : ""}`],
    ["متوسط الحضور", st.attendance !== null ? `${st.attendance}%` : "—"],
    ["اللقاءات المنفذة", `${st.held} من ${st.meetings}`],
    ...(parents ? [] : [["المصروف من المعتمد", `${pct(st.spent, st.planned) ?? "—"}%`] as [string, string]]),
  ] : [];
  const block = (t: string, items: string[]) => items.length > 0 && (
    <div className="flex flex-col gap-1 break-inside-avoid">
      <h3 className="m-0 text-[15px] font-semibold border-b-2 border-orange pb-1">{t}</h3>
      <ul className="m-0 ps-5 text-[14px] flex flex-col gap-0.5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
  return (
    <>
      <div className="no-print rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-wrap items-center gap-3">
        <Link href={`/projects/${id}/closing?s=report`} className={buttonClass("ghost")}>
          <Icon name="back" size={18} />
          رجوع للتقرير
        </Link>
        <span className="flex-1 min-w-[180px] flex flex-wrap gap-2">
          <Link href={`/projects/${id}/closing/print`} className={buttonClass(parents ? "ghost" : "primary")}>التقرير الكامل</Link>
          <Link href={`/projects/${id}/closing/print?v=parents`} className={buttonClass(parents ? "primary" : "ghost")}>نسخة أولياء الأمور</Link>
        </span>
        <ExportButton />
      </div>
      <p className="no-print m-0 text-[13px] text-muted">
        {parents ? "نسخة أولياء الأمور بلا أرقام مالية ولا بيانات فريق." : "النسخة الكاملة فيها الأرقام المالية، وتُشارك حسب الصلاحية."}
      </p>
      <PrintHeader title={title} />
      <section className="print-flat rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="m-0 font-display font-semibold text-[18px] text-navy">{title}</h2>
          {!parents && <span className="text-[13px] text-muted">{REPORT_STATUS[r?.status ?? "draft"].label}{r?.decided_at && r.status === "approved" ? ` · ${formatDate(r.decided_at)}` : ""}</span>}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {nums.map(([l, v]) => (
            <div key={l} className="rounded-[10px] border border-line p-2.5 flex flex-col">
              <span className="text-[12px] text-muted">{l}</span>
              <b className="font-display text-[18px]">{v}</b>
            </div>
          ))}
        </div>
        {block("الأهداف", goals.map((g) => `${g.text}: ${LEVELS.find((l) => l.key === g.level)?.label ?? "لم يُحدد"}`))}
        {WHOS.map((w) => <div key={w}>{block(`رأي ${WHO_LABEL[w]}`, (scores[w] ?? []).filter((s) => s.v !== null).map((s) => `${s.q}: ${s.v} من 5`))}</div>)}
        {block("ما نجح", r?.went_well ?? [])}
        {!parents && block("ما يحتاج تحسيناً", r?.improve ?? [])}
        {!parents && block("التوصيات", (st?.recommendations ?? []).map((x) => x.body))}
        {!parents && st && block("الفريق والعمل", [
          `الفريق: ${arCount(st.team, ["مشرف واحد", "مشرفان", "مشرفين", "مشرفاً"])} في ${arCount(st.committees, ["لجنة واحدة", "لجنتين", "لجان", "لجنة"])}`, `قرارات الاجتماعات: ${st.decisions}`,
          `التغييرات المسجلة: ${st.changes}`, `المواد الإعلامية: ${st.media}`,
        ])}
        {r?.leader_note && (
          <div className="flex flex-col gap-1 break-inside-avoid">
            <h3 className="m-0 text-[15px] font-semibold border-b-2 border-orange pb-1">كلمة قائد المشروع</h3>
            <p className="m-0 text-[14px] whitespace-pre-line">{r.leader_note}</p>
          </div>
        )}
      </section>
    </>
  );
}
