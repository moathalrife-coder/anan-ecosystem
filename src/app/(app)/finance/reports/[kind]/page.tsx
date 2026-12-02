import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { canSeeNav } from "@/lib/roles";
import { riyadhToday } from "@/lib/team";
import { formatSAR } from "@/lib/format";
import { REPORTS, buildReport, isReportKind, type Cell } from "@/lib/data/financeReports";
import { PrintHeader } from "@/components/export/PrintFrame";
import { ExportButton } from "@/components/export/ExportButton";
import { Forbidden } from "@/components/pages/Forbidden";
import { PageBody } from "@/components/pages/PageBody";
import { Icon } from "@/components/ui/Icon";
import { buttonClass } from "@/components/ui/Button";

export const metadata: Metadata = { title: "تقرير مالي" };

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** تقرير مالي: جدول واحد بفلتر الفترة والمرحلة، يُطبع PDF بهوية عنان أو يُنزَّل إكسل */
export default async function FinanceReport({ params, searchParams }: PageProps<"/finance/reports/[kind]">) {
  const { kind } = await params;
  if (!isReportKind(kind)) notFound();
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "finance", user.grants) && !user.grants.includes("approve_invoices")) return <Forbidden title="المالية" />;
  const sp = await searchParams;
  const from = str(sp.from) && dateRe.test(str(sp.from)!) ? str(sp.from) : undefined;
  const to = str(sp.to) && dateRe.test(str(sp.to)!) ? str(sp.to) : undefined;
  const stage = str(sp.stage) || undefined;
  const meta = REPORTS[kind];
  const r = await buildReport(kind, { from, to, stage }, riyadhToday());
  const qs = new URLSearchParams({ ...(from && { from }), ...(to && { to }), ...(stage && { stage }) }).toString();
  const cell = (c: Cell, money?: boolean) => (money && typeof c === "number" ? formatSAR(c) : c === "" ? "" : String(c));
  const neg = (c: Cell, money?: boolean) => money && typeof c === "number" && c < 0;
  const ctl = "min-h-11 px-3 rounded-[12px] border border-line-strong bg-surface";

  return (
    <PageBody gap="gap-4">
      <div className="no-print flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/finance" className={buttonClass("ghost")}>
            <Icon name="back" size={18} />
            المالية
          </Link>
          <span className="flex-1" />
          <a href={`/finance/reports/${kind}/excel${qs ? `?${qs}` : ""}`} className={buttonClass("ghost")} download>
            <Icon name="text" size={20} />
            ملف إكسل
          </a>
          <ExportButton />
        </div>
        <form method="get" className="flex flex-wrap items-end gap-3">
          {meta.dated && (
            <>
              <label className="flex flex-col gap-1.5 text-[14px] font-semibold">
                من
                <input type="date" name="from" defaultValue={from} className={ctl} />
              </label>
              <label className="flex flex-col gap-1.5 text-[14px] font-semibold">
                إلى
                <input type="date" name="to" defaultValue={to} className={ctl} />
              </label>
            </>
          )}
          {r.stages.length > 1 && (
            <label className="flex flex-col gap-1.5 text-[14px] font-semibold">
              المرحلة
              <select name="stage" defaultValue={stage ?? ""} className={ctl}>
                <option value="">كل المراحل</option>
                {r.stages.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
              </select>
            </label>
          )}
          {(meta.dated || r.stages.length > 1) && <button type="submit" className={buttonClass("ghost")}>عرض</button>}
        </form>
      </div>

      <PrintHeader title={r.title} />
      <section className="print-flat rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-4 sm:p-5 flex flex-col gap-4 min-w-0">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 font-display font-bold text-[22px] leading-9 text-navy flex items-center gap-2">
            <Icon name={meta.icon} size={24} className="text-blue" />
            {r.title}
          </h1>
          <p className="m-0 text-[15px] text-muted">{r.lead}</p>
        </div>
        {r.groups.length > 0 && (
          /* الجدول بالأسلوب السويسري: خطوط أفقية فقط، والأرقام محاذاة لنهاية الخلية بعرض ثابت */
          <div className="overflow-x-auto print:overflow-visible -mx-1 px-1">
            <table className="w-full border-collapse text-[14px] leading-6 tabular-nums print:text-[11px]">
              <thead>
                <tr className="text-muted border-b-2 border-navy">
                  {r.columns.map((c) => (
                    <th key={c.label} className={`${c.money ? "text-end" : "text-start"} text-[13px] font-bold px-3 pt-1 pb-2.5 whitespace-nowrap print:whitespace-normal ${c.wide ? "min-w-[160px] print:min-w-0" : ""}`}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              {r.groups.map((g) => (
                <tbody key={g.title} className="break-inside-avoid">
                  <tr>
                    <th colSpan={r.columns.length} className="text-start px-3 pt-6 pb-2 text-[15px] font-bold text-navy">
                      <span className="inline-block w-2 h-2 rounded-full bg-accent me-2 align-middle" aria-hidden />
                      {g.title}
                    </th>
                  </tr>
                  {g.rows.map((row, k) => (
                    <tr key={k} className="border-t border-line align-top">
                      {row.map((c, j) => (
                        <td key={j} className={`px-3 py-2.5 ${r.columns[j]?.money ? "text-end" : ""} ${r.columns[j]?.wide ? "min-w-[160px] print:min-w-0" : "whitespace-nowrap print:whitespace-normal"} ${neg(c, r.columns[j]?.money) ? "text-danger font-bold" : ""}`}>
                          {cell(c, r.columns[j]?.money)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {g.total && (
                    <tr className="border-t border-navy font-bold text-navy">
                      {g.total.map((c, j) => <td key={j} className={`px-3 py-2.5 whitespace-nowrap ${r.columns[j]?.money ? "text-end" : ""} ${neg(c, r.columns[j]?.money) ? "text-danger" : ""}`}>{cell(c, r.columns[j]?.money)}</td>)}
                    </tr>
                  )}
                </tbody>
              ))}
              {r.total && (
                <tfoot>
                  <tr className="border-t-[3px] border-double border-navy bg-cream font-bold text-navy text-[15px]">
                    {r.total.map((c, j) => <td key={j} className={`px-3 py-3.5 whitespace-nowrap ${r.columns[j]?.money ? "text-end" : ""} ${neg(c, r.columns[j]?.money) ? "text-danger" : ""}`}>{cell(c, r.columns[j]?.money)}</td>)}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </section>
    </PageBody>
  );
}
