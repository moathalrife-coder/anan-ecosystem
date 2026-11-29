import "server-only";
import { createClient } from "@/lib/supabase/server";
import { SECTION_LABEL, STAGE_LABEL, type Section, type StageLevel } from "@/lib/roles";
import { committeeOf, type Committee } from "@/lib/team";
import { INVOICE_KIND, PAY_METHOD, sum, type CustodyAccount, type InvoiceKind, type PayMethod } from "@/lib/finance";
import { formatDate, formatSAR } from "@/lib/format";

type Proj = { id: string; name: string; section: Section; stage_level: StageLevel; status: string };

/** مفتاح المرحلة للفلترة: القسم والمرحلة الدراسية */
export const stageKey = (p: { section: Section; stage_level: StageLevel }) => `${p.section}.${p.stage_level}`;
export const stageName = (p: { section: Section; stage_level: StageLevel }) =>
  `${STAGE_LABEL[p.stage_level].replace("المرحلة ", "")} · ${SECTION_LABEL[p.section]}`;

export type FinanceProject = Proj & {
  stage: string;
  stageName: string;
  final: boolean;
  planned: number;
  spent: number;
  held: number;
  remaining: number;
  custody: number;
  waiting: number;
};

async function visibleProjects() {
  const supabase = await createClient();
  const { data } = await supabase.from("projects").select("id, name, section, stage_level, status").order("name");
  return (data ?? []) as Proj[];
}

/** جدول المشاريع في المالية: المعتمد والمصروف والمتبقي والعهد المفتوحة وما ينتظر، لكل مشروع له ميزانية */
export async function financeProjects(): Promise<FinanceProject[]> {
  const supabase = await createClient();
  const [projects, heads, lines, invoices, moves, custody, acc] = await Promise.all([
    visibleProjects(),
    supabase.from("project_budgets").select("project_id, status"),
    supabase.from("budget_lines").select("project_id, planned").limit(10000),
    supabase.from("invoices").select("project_id, total, status").in("status", ["pending", "approved"]).limit(10000),
    supabase.from("budget_moves").select("project_id").eq("status", "pending"),
    supabase.from("custody_transfers").select("project_id").eq("status", "pending").not("project_id", "is", null),
    supabase.rpc("custody_accounts", { p_project: null }),
  ]);
  const head = new Map(((heads.data ?? []) as { project_id: string; status: string }[]).map((h) => [h.project_id, h.status]));
  const by = <T extends { project_id: string | null }>(rows: T[] | null, pid: string) => (rows ?? []).filter((r) => r.project_id === pid);
  const inv = (invoices.data ?? []) as { project_id: string; total: number; status: string }[];
  const accounts = (acc.data ?? []) as CustodyAccount[];
  return projects
    .filter((p) => head.has(p.id))
    .map((p) => {
      const planned = sum(by(lines.data as { project_id: string; planned: number }[], p.id).map((l) => Number(l.planned)));
      const mine = by(inv, p.id);
      const spent = sum(mine.filter((i) => i.status === "approved").map((i) => Number(i.total)));
      const held = sum(mine.filter((i) => i.status === "pending").map((i) => Number(i.total)));
      return {
        ...p,
        stage: stageKey(p),
        stageName: stageName(p),
        final: head.get(p.id) === "final",
        planned,
        spent,
        held,
        remaining: planned - spent - held,
        custody: sum(accounts.filter((a) => a.project_id === p.id).map((a) => Math.max(0, Number(a.balance)))),
        waiting: mine.filter((i) => i.status === "pending").length + by(moves.data as { project_id: string }[], p.id).length
          + by(custody.data as { project_id: string | null }[], p.id).length,
      };
    });
}

// ---------------------------------------------------------------------
// التقارير: كل تقرير جدول واحد يُعرض ويُطبع ويُصدَّر إكسل من نفس البيانات
// ---------------------------------------------------------------------

export const REPORTS = {
  spend: { name: "مصروفات الفترة", icon: "chart", desc: "كل المصروف المعتمد حسب المشروع والبند والمرحلة.", dated: true },
  budget: { name: "مقارنة المعتمد بالمصروف", icon: "coins", desc: "أين تجاوزنا، وأين وفّرنا، في كل بند.", dated: false },
  custody: { name: "العهد المفتوحة", icon: "wallet", desc: "من يحمل عهدة، وكم، ومنذ متى.", dated: false },
  nodoc: { name: "المصروف بدون فاتورة", icon: "warning", desc: "المصروف غير الموثق وأسبابه.", dated: true },
} as const;
export type ReportKind = keyof typeof REPORTS;
export const isReportKind = (k: string): k is ReportKind => k in REPORTS;

export type Cell = string | number;
export type Report = {
  title: string;
  lead: string;
  columns: { label: string; money?: boolean; wide?: boolean }[];
  /** صفوف مجمّعة: عنوان المجموعة (المشروع غالباً) ثم صفوفها ومجموعها */
  groups: { title: string; rows: Cell[][]; total?: Cell[] }[];
  total?: Cell[];
  stages: { key: string; name: string }[];
};

export type ReportFilter = { from?: string; to?: string; stage?: string };

type InvRow = {
  project_id: string; project_name: string; vendor: string; total: number; kind: InvoiceKind; pay_method: PayMethod;
  spent_on: string | null; created_at: string; status: string; no_doc_reason: string | null; committee: Committee | null;
  line: { name: string } | null; creator: { full_name: string } | null;
};

const inRange = (d: string | null, f: ReportFilter) => !!d && (!f.from || d >= f.from) && (!f.to || d <= f.to);
const daysSince = (d: string | null, today: string) => (d ? Math.max(0, Math.round((Date.parse(today) - Date.parse(d.slice(0, 10))) / 86400000)) : 0);

export async function buildReport(kind: ReportKind, f: ReportFilter, today: string): Promise<Report> {
  const supabase = await createClient();
  const projects = await visibleProjects();
  const pmap = new Map(projects.map((p) => [p.id, p]));
  const stages = [...new Map(projects.map((p) => [stageKey(p), stageName(p)])).entries()].map(([key, name]) => ({ key, name }));
  const okProj = (pid: string | null) => {
    if (!f.stage) return true;
    const p = pid ? pmap.get(pid) : undefined;
    return !!p && stageKey(p) === f.stage;
  };
  const meta = REPORTS[kind];
  const period = meta.dated && (f.from || f.to) ? ` · ${f.from ? formatDate(f.from) : "البداية"} إلى ${f.to ? formatDate(f.to) : "اليوم"}` : "";
  const stageTxt = f.stage ? ` · ${stages.find((s) => s.key === f.stage)?.name ?? ""}` : "";
  const base = { title: meta.name + period + stageTxt, stages };
  const groupBy = <T,>(rows: T[], key: (r: T) => string) => {
    const m = new Map<string, T[]>();
    for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
    return [...m.entries()];
  };

  if (kind === "spend" || kind === "nodoc") {
    let q = supabase.from("invoices")
      .select("project_id, project_name, vendor, total, kind, pay_method, spent_on, created_at, status, no_doc_reason, committee, line:budget_lines!invoices_line_id_fkey(name), creator:profiles!invoices_created_by_fkey(full_name)")
      .order("spent_on", { ascending: true }).limit(5000);
    q = kind === "spend" ? q.eq("status", "approved") : q.eq("kind", "none").in("status", ["pending", "approved"]);
    const { data } = await q;
    const rows = ((data ?? []) as unknown as InvRow[])
      .filter((i) => okProj(i.project_id) && inRange(i.spent_on ?? i.created_at.slice(0, 10), f));
    const when = (i: InvRow) => formatDate(i.spent_on ?? i.created_at);
    const line = (i: InvRow) => i.line?.name ?? committeeOf(i.committee);
    if (kind === "spend") {
      const groups = groupBy(rows, (i) => i.project_name).map(([title, list]) => ({
        title: `${title} · ${pmap.get(list[0].project_id) ? stageName(pmap.get(list[0].project_id)!) : ""}`,
        rows: list.map((i) => [when(i), line(i), i.vendor, INVOICE_KIND[i.kind], PAY_METHOD[i.pay_method], i.creator?.full_name ?? "", Number(i.total)]),
        total: ["", "", "", "", "", "المجموع", sum(list.map((i) => Number(i.total)))],
      }));
      return {
        ...base,
        lead: rows.length ? `${rows.length} فاتورة معتمدة في ${groups.length} ${groups.length === 1 ? "مشروع" : "مشاريع"}.` : "لا مصروف معتمد في هذه الفترة.",
        columns: [{ label: "التاريخ" }, { label: "البند" }, { label: "الجهة", wide: true }, { label: "النوع" }, { label: "الدفع" }, { label: "رفعها" }, { label: "المبلغ", money: true }],
        groups,
        total: rows.length ? ["", "", "", "", "", "الإجمالي", sum(rows.map((i) => Number(i.total)))] : undefined,
      };
    }
    const groups = groupBy(rows, (i) => i.project_name).map(([title, list]) => ({
      title,
      rows: list.map((i) => [when(i), line(i), i.vendor, i.no_doc_reason ?? "", i.status === "approved" ? "معتمدة" : "بانتظار المحاسب", i.creator?.full_name ?? "", Number(i.total)]),
      total: ["", "", "", "", "", "المجموع", sum(list.map((i) => Number(i.total)))],
    }));
    return {
      ...base,
      lead: rows.length ? `${rows.length} مصروف بدون فاتورة. راجع السبب والإثبات البديل لكل واحد.` : "لا مصروف بدون فاتورة في هذه الفترة.",
      columns: [{ label: "التاريخ" }, { label: "البند" }, { label: "الجهة" }, { label: "السبب", wide: true }, { label: "الحالة" }, { label: "رفعها" }, { label: "المبلغ", money: true }],
      groups,
      total: rows.length ? ["", "", "", "", "", "الإجمالي", sum(rows.map((i) => Number(i.total)))] : undefined,
    };
  }

  if (kind === "budget") {
    const [lines, inv] = await Promise.all([
      supabase.from("budget_lines").select("id, project_id, name, committee, planned, sort").order("sort").order("name").limit(10000),
      supabase.from("invoices").select("line_id, total, status").in("status", ["pending", "approved"]).limit(10000),
    ]);
    const invs = (inv.data ?? []) as { line_id: string; total: number; status: string }[];
    const ls = ((lines.data ?? []) as { id: string; project_id: string; name: string; committee: Committee | null; planned: number }[])
      .filter((l) => okProj(l.project_id) && pmap.has(l.project_id));
    const calc = (l: (typeof ls)[number]) => {
      const mine = invs.filter((i) => i.line_id === l.id);
      const spent = sum(mine.filter((i) => i.status === "approved").map((i) => Number(i.total)));
      const held = sum(mine.filter((i) => i.status === "pending").map((i) => Number(i.total)));
      const planned = Number(l.planned);
      return { planned, spent, held, rem: planned - spent - held };
    };
    const pct = (spent: number, planned: number) => (planned > 0 ? `${Math.round((spent / planned) * 100)}٪` : "—");
    const state = (c: ReturnType<typeof calc>) => (c.rem < 0 ? "تجاوز" : c.spent + c.held === 0 ? "لم يُصرف" : c.rem === 0 ? "مكتمل" : "ضمن الحد");
    let over = 0;
    const groups = groupBy(ls, (l) => l.project_id).map(([pid, list]) => {
      const cs = list.map(calc);
      over += cs.filter((c) => c.rem < 0).length;
      const t = { planned: sum(cs.map((c) => c.planned)), spent: sum(cs.map((c) => c.spent)), held: sum(cs.map((c) => c.held)) };
      return {
        title: `${pmap.get(pid)!.name} · ${stageName(pmap.get(pid)!)}`,
        rows: list.map((l, k) => [l.name, cs[k].planned, cs[k].spent, cs[k].held, cs[k].rem, pct(cs[k].spent, cs[k].planned), state(cs[k])]),
        total: ["المجموع", t.planned, t.spent, t.held, t.planned - t.spent - t.held, pct(t.spent, t.planned), ""],
      };
    });
    const all = ls.map(calc);
    const T = { planned: sum(all.map((c) => c.planned)), spent: sum(all.map((c) => c.spent)), held: sum(all.map((c) => c.held)) };
    return {
      ...base,
      lead: ls.length ? (over ? `${over} ${over === 1 ? "بند تجاوز" : "بنود تجاوزت"} المعتمد.` : "كل البنود ضمن المعتمد.") : "لا ميزانيات بعد.",
      columns: [{ label: "البند", wide: true }, { label: "المعتمد", money: true }, { label: "المصروف", money: true }, { label: "قيد المراجعة", money: true }, { label: "المتبقي", money: true }, { label: "نسبة الصرف" }, { label: "الحالة" }],
      groups,
      total: ls.length ? ["الإجمالي", T.planned, T.spent, T.held, T.planned - T.spent - T.held, pct(T.spent, T.planned), ""] : undefined,
    };
  }

  // العهد المفتوحة
  const { data } = await supabase.rpc("custody_accounts", { p_project: null });
  const accs = ((data ?? []) as CustodyAccount[])
    .map((a) => ({ ...a, balance: Number(a.balance), received: Number(a.received), spent: Number(a.spent), pending_in: Number(a.pending_in) }))
    .filter((a) => (a.balance !== 0 || a.pending_in > 0) && (a.project_id ? okProj(a.project_id) : !f.stage));
  const groups = groupBy(accs, (a) => a.project_name ?? "عهد المراحل").map(([title, list]) => ({
    title,
    rows: list.map((a) => [a.holder_name, a.received, a.spent, a.balance < 0 ? `مستحق له ${formatSAR(Math.abs(a.balance))}` : a.balance, a.pending_in || "", a.last_at ? formatDate(a.last_at) : "", daysSince(a.last_at, today)]),
  }));
  const inHand = sum(accs.filter((a) => a.balance > 0).map((a) => a.balance));
  return {
    ...base,
    lead: accs.length ? `${accs.length} ${accs.length === 1 ? "عهدة مفتوحة" : "عهد مفتوحة"}. الأقدم حركةً أولى بالمتابعة.` : "كل العهد مسوّاة.",
    columns: [{ label: "صاحب العهدة", wide: true }, { label: "استلم", money: true }, { label: "صرف بفواتير", money: true }, { label: "في يده", money: true }, { label: "بانتظار تأكيده", money: true }, { label: "آخر حركة" }, { label: "أيام بلا حركة" }],
    groups: groups.map((g) => ({ ...g, rows: g.rows.sort((a, b) => Number(b[6]) - Number(a[6])) })),
    total: accs.length ? ["الإجمالي", "", "", inHand, "", "", ""] : undefined,
  };
}

/** ملف CSV يفتحه إكسل بالعربية (مع BOM) */
export function reportCsv(r: Report) {
  const esc = (c: Cell) => {
    const s = String(c ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const out: Cell[][] = [[r.title], [], ["المجموعة", ...r.columns.map((c) => c.label)]];
  for (const g of r.groups) {
    for (const row of g.rows) out.push([g.title, ...row]);
    if (g.total) out.push([g.title, ...g.total]);
  }
  if (r.total) out.push(["", ...r.total]);
  return "﻿" + out.map((row) => row.map(esc).join(",")).join("\r\n");
}
