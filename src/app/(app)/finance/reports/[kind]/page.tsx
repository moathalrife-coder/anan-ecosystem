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
      <section className="print-flat rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 sm:p-5 flex flex-col gap-4 min-w-0">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 font-display font-semibold text-[22px] text-navy flex items-center gap-2">
            <Icon name={meta.icon} size={24} className="text-blue" />
            {r.title}
          </h1>
          <p className="m-0 text-[15px] text-muted">{r.lead}</p>
        </div>
        {r.groups.length > 0 && (
          <div className="border border-line rounded-[12px] overflow-x-auto print:overflow-visible">
            <table className="w-full border-collapse text-[14px] print:text-[11px]">
              <thead>
                <tr className="bg-surface-2 text-muted">
                  {r.columns.map((c) => (
                    <th key={c.label} className={`text-start font-semibold px-3 py-2.5 whitespace-nowrap print:whitespace-normal ${c.wide ? "min-w-[160px] print:min-w-0" : ""}`}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              {r.groups.map((g) => (
                <tbody key={g.title} className="break-inside-avoid">
                  <tr className="border-t-2 border-orange">
                    <th colSpan={r.columns.length} className="text-start px-3 pt-3 pb-1.5 text-[15px] font-semibold text-navy">{g.title}</th>
                  </tr>
                  {g.rows.map((row, k) => (
                    <tr key={k} className="border-t border-line align-top">
                      {row.map((c, j) => (
                        <td key={j} className={`px-3 py-2 ${r.columns[j]?.wide ? "min-w-[160px] print:min-w-0" : "whitespace-nowrap print:whitespace-normal"} ${neg(c, r.columns[j]?.money) ? "text-accent-text font-semibold" : ""}`}>
                          {cell(c, r.columns[j]?.money)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {g.total && (
                    <tr className="border-t border-line bg-page font-semibold">
                      {g.total.map((c, j) => <td key={j} className={`px-3 py-2 whitespace-nowrap ${neg(c, r.columns[j]?.money) ? "text-accent-text" : ""}`}>{cell(c, r.columns[j]?.money)}</td>)}
                    </tr>
                  )}
                </tbody>
              ))}
              {r.total && (
                <tfoot>
                  <tr className="border-t-2 border-navy bg-blue-tint font-bold text-navy">
                    {r.total.map((c, j) => <td key={j} className={`px-3 py-2.5 whitespace-nowrap ${neg(c, r.columns[j]?.money) ? "text-accent-text" : ""}`}>{cell(c, r.columns[j]?.money)}</td>)}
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
