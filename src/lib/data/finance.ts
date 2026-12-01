import "server-only";
import type { LineSums } from "@/lib/finance";
import { createClient } from "@/lib/supabase/server";
import { SECTION_LABEL, STAGE_LABEL } from "@/lib/roles";
import { COMMITTEE_LABEL } from "@/lib/team";
import type { BudgetHead, BudgetLine, BudgetMove, CustodyAccount, CustodyTransfer, Invoice } from "@/lib/finance";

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
  const [head, lines, invoices, totals] = await Promise.all([
    supabase.from("project_budgets").select("project_id, cap, status, finalized_at").eq("project_id", projectId).maybeSingle(),
    supabase.from("budget_lines").select(LINE_COLS).eq("project_id", projectId).order("sort").order("name"),
    supabase.from("invoices").select(INV_COLS).eq("project_id", projectId).neq("status", "cancelled").order("created_at", { ascending: false }),
    supabase.rpc("budget_line_totals", { p_project: projectId }),
  ]);
  return {
    head: (head.data ?? null) as BudgetHead | null,
    lines: (lines.data ?? []) as BudgetLine[],
    /** مجاميع كل بند من الخادم: صحيحة حتى لمن لا يرى كل الفواتير */
    sums: Object.fromEntries(((totals.data ?? []) as { line_id: string; reserved: number; spent: number }[])
      .map((t) => [t.line_id, { reserved: Number(t.reserved), spent: Number(t.spent) }])) as LineSums,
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
    approver ? supabase.from("invoices").select("id, project_id, created_by, created_at").eq("status", "pending").order("created_at").limit(300) : Promise.resolve({ data: [] }),
    supabase.from("invoices").select("id, project_id, project_name, vendor, total, decided_at").eq("status", "returned").eq("created_by", userId).limit(50),
  ]);
  return {
    pending: (pending.data ?? []) as { id: string; project_id: string; created_by: string | null; created_at: string }[],
    returned: (returned.data ?? []) as { id: string; project_id: string; project_name: string; vendor: string; total: number; decided_at: string | null }[],
  };
}

const TR_COLS =
  "id, from_id, from_project, to_id, project_id, amount, purpose, note, file_path, file_name, status, reply_note, created_by, created_at, answered_at, sender:profiles!custody_transfers_from_id_fkey(full_name), receiver:profiles!custody_transfers_to_id_fkey(full_name), project:projects!custody_transfers_project_id_fkey(name)";

/** حسابات العهد وتحويلاتها: لمشروع، أو كل ما يراه المستخدم */
export async function getCustody(projectId?: string) {
  const supabase = await createClient();
  let tq = supabase.from("custody_transfers").select(TR_COLS).neq("status", "cancelled").order("created_at", { ascending: false }).limit(200);
  if (projectId) tq = tq.or(`project_id.eq.${projectId},from_project.eq.${projectId}`);
  const [acc, tr] = await Promise.all([supabase.rpc("custody_accounts", { p_project: projectId ?? null }), tq]);
  const transfers = (tr.data ?? []) as unknown as CustodyTransfer[];
  const paths = transfers.filter((t) => t.file_path).map((t) => t.file_path!);
  const signed = paths.length ? (await supabase.storage.from("project-files").createSignedUrls(paths, 3600)).data ?? [] : [];
  const url = new Map(signed.map((s) => [s.path, s.signedUrl]));
  return {
    accounts: ((acc.data ?? []) as CustodyAccount[]).map((a) => ({
      ...a, received: Number(a.received), sent: Number(a.sent), spent: Number(a.spent), settled: Number(a.settled),
      balance: Number(a.balance), pending_in: Number(a.pending_in), pending_out: Number(a.pending_out),
    })),
    transfers: transfers.map((t) => ({ ...t, amount: Number(t.amount), url: t.file_path ? url.get(t.file_path) ?? null : null })),
  };
}

export async function listMoves(projectId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("budget_moves")
    .select("id, project_id, from_line, to_line, amount, reason, status, decision_note, requested_by, created_at, decided_at, requester:profiles!budget_moves_requested_by_fkey(full_name)")
    .eq("project_id", projectId).neq("status", "cancelled").order("created_at", { ascending: false });
  return ((data ?? []) as unknown as BudgetMove[]).map((m) => ({ ...m, amount: Number(m.amount) }));
}

/** فواتير مدفوعة شخصياً ومعتمدة ولم تُصرف لأصحابها بعد */
export async function listReimbursements() {
  const supabase = await createClient();
  const { data } = await supabase.from("invoices").select(INV_COLS + ", payer:profiles!invoices_payer_id_fkey(full_name)")
    .eq("status", "approved").eq("pay_method", "personal").is("reimbursed_at", null).order("decided_at").limit(300);
  return (data ?? []) as unknown as (Invoice & { payer: { full_name: string } | null })[];
}

/** من يمكن تحويل العهدة له: قادة المراحل (بلا مشروع)، أو قائد المشروع وفريقه */
export async function custodyRecipients(projectId: string | null) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("custody_recipients", { p_project: projectId });
  const seen = new Set<string>();
  const words: Record<string, string> = { ...SECTION_LABEL, ...STAGE_LABEL, ...COMMITTEE_LABEL };
  return ((data ?? []) as { user_id: string; full_name: string; label: string }[])
    .filter((r) => !seen.has(r.user_id) && !!seen.add(r.user_id))
    .map((r) => ({ ...r, label: r.label.replace(/[a-z_]+/g, (w) => words[w] ?? w) }));
}

/** عهد المستخدم نفسه (في كل المشاريع وعهدة المرحلة) */
export async function myAccounts(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("custody_accounts", { p_project: null });
  return ((data ?? []) as CustodyAccount[]).filter((a) => a.holder_id === userId).map((a) => ({ ...a, balance: Number(a.balance) }));
}

/** للرئيسية: عهد تنتظر تأكيدي، والمناقلات المعلّقة فيما أراه */
export async function moneyInbox(userId: string) {
  const supabase = await createClient();
  const [tr, mv] = await Promise.all([
    supabase.from("custody_transfers").select("id, project_id, amount, purpose, created_at, sender:profiles!custody_transfers_from_id_fkey(full_name)")
      .eq("to_id", userId).eq("status", "pending"),
    supabase.from("budget_moves").select("id, project_id, amount, requested_by, created_at, from:budget_lines!budget_moves_from_line_fkey(name), to:budget_lines!budget_moves_to_line_fkey(name)")
      .eq("status", "pending"),
  ]);
  return {
    transfers: ((tr.data ?? []) as unknown as { id: string; project_id: string | null; amount: number; purpose: string; created_at: string; sender: { full_name: string } | null }[]),
    moves: ((mv.data ?? []) as unknown as { id: string; project_id: string; amount: number; requested_by: string | null; created_at: string; from: { name: string } | null; to: { name: string } | null }[]),
  };
}
