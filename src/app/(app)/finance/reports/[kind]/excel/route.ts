import { getCurrentUser } from "@/lib/auth/session";
import { canSeeNav } from "@/lib/roles";
import { riyadhToday } from "@/lib/team";
import { REPORTS, buildReport, isReportKind, reportCsv } from "@/lib/data/financeReports";

const dateRe = /^\d{4}-\d{2}-\d{2}$/;

/** تنزيل التقرير ملفاً يفتحه إكسل (بنفس الفلترة المعروضة) */
export async function GET(req: Request, { params }: RouteContext<"/finance/reports/[kind]/excel">) {
  const { kind } = await params;
  if (!isReportKind(kind)) return new Response("غير موجود", { status: 404 });
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "finance", user.grants) && !user.grants.includes("approve_invoices")) return new Response("غير مسموح", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const d = (k: string) => (dateRe.test(sp.get(k) ?? "") ? sp.get(k)! : undefined);
  const today = riyadhToday();
  const r = await buildReport(kind, { from: d("from"), to: d("to"), stage: sp.get("stage") || undefined }, today);
  const name = encodeURIComponent(`${REPORTS[kind].name} ${today}.csv`);
  return new Response(reportCsv(r), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="report.csv"; filename*=UTF-8''${name}`,
      "Cache-Control": "no-store",
    },
  });
}
