import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { BudgetHead, BudgetLine, Invoice } from "@/lib/finance";

const LINE_COLS = "id, project_id, name, grp, committee, planned, note, sort";
const INV_COLS =
  "id, project_id, project_name, line_id, committee, vendor, subtotal, vat, total, kind, no_doc_reason, pay_method, payer_id, spent_on, file_path, file_name, note, status, decision_note, created_by, decided_at, created_at, creator:profiles!invoices_created_by_fkey(full_name), line:budget_lines!invoices_line_id_fkey(name)";

type Supa = Awaited<ReturnType<typeof createClient>>;

/** روابط مؤقتة لصور الفواتير */
async function withUrls(supabase: Supa, list: Invoice[]) {
  const paths = list.filter((i) => i.file_path).map((i) => i.file_path!);
  const signed = paths.length ? (await supabase.storage.from("project-files").createSignedUrls(paths, 3600)).data ?? [] : [];
  const url = new Map(signed.map((s) => [s.path, s.signedUrl]));
  return list.map((i) => ({ ...i, url: i.file_path ? url.get(i.file_path) ?? null : null }));
}

/** ميزانية مشروع: رأسها وبنودها وكل فواتيرها */
export async function getBudget(projectId: string) {
  const supabase = await createClient();
  const [head, lines, invoices] = await Promise.all([
    supabase.from("project_budgets").select("project_id, cap, status, finalized_at").eq("project_id", projectId).maybeSingle(),
    supabase.from("budget_lines").select(LINE_COLS).eq("project_id", projectId).order("sort").order("name"),
    supabase.from("invoices").select(INV_COLS).eq("project_id", projectId).neq("status", "cancelled").order("created_at", { ascending: false }),
  ]);
  return {
    head: (head.data ?? null) as BudgetHead | null,
    lines: (lines.data ?? []) as BudgetLine[],
    invoices: await withUrls(supabase, (invoices.data ?? []) as unknown as Invoice[]),
  };
}

/** طابور المحاسب: ما بانتظار القرار عبر المشاريع، وآخر القرارات، والبنود التي تخصها */
export async function getInvoiceQueue() {
  const supabase = await createClient();
  const [pending, recent] = await Promise.all([
    supabase.from("invoices").select(INV_COLS).eq("status", "pending").order("created_at").limit(300),
    supabase.from("invoices").select(INV_COLS).in("status", ["approved", "returned", "rejected"]).order("decided_at", { ascending: false }).limit(30),
  ]);
  const queue = (pending.data ?? []) as unknown as Invoice[];
  const lineIds = [...new Set(queue.map((i) => i.line_id))];
  const [lines, spent] = lineIds.length
    ? await Promise.all([
        supabase.from("budget_lines").select(LINE_COLS).in("id", lineIds),
        supabase.from("invoices").select("line_id, total").in("line_id", lineIds).in("status", ["pending", "approved"]),
      ])
    : [{ data: [] }, { data: [] }];
  // المتبقي في كل بند بعد المعتمد والمحجوز (كما يحسبه الخادم في الاعتماد الجماعي)
  const remaining: Record<string, number> = {};
  for (const l of (lines.data ?? []) as BudgetLine[]) remaining[l.id] = Number(l.planned);
  for (const s of (spent.data ?? []) as { line_id: string; total: number }[]) if (s.line_id in remaining) remaining[s.line_id] -= Number(s.total);
  return {
    queue: await withUrls(supabase, queue),
    recent: (recent.data ?? []) as unknown as Invoice[],
    remaining,
  };
}

/** عدد ما بانتظار المحاسب، وفواتيري المعادة (للرئيسية) */
export async function invoiceInbox(userId: string, approver: boolean) {
  const supabase = await createClient();
  const [pending, returned] = await Promise.all([
    approver ? supabase.from("invoices").select("id, created_at").eq("status", "pending").order("created_at").limit(300) : Promise.resolve({ data: [] }),
    supabase.from("invoices").select("id, project_id, project_name, vendor, total, decided_at").eq("status", "returned").eq("created_by", userId).limit(50),
  ]);
  return {
    pending: (pending.data ?? []) as { id: string; created_at: string }[],
    returned: (returned.data ?? []) as { id: string; project_id: string; project_name: string; vendor: string; total: number; decided_at: string | null }[],
  };
}
