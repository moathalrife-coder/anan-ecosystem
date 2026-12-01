import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getTeam } from "@/lib/data/team";
import { custodyRecipients, getBudget, getCustody, listMoves, myAccounts } from "@/lib/data/finance";
import { getCurrentUser } from "@/lib/auth/session";
import { canWriteProject, isLocked, isPMIn } from "@/lib/proposals";
import { getRules } from "@/lib/data/approvals";
import { canDecideMove, stageApprovesInvoices } from "@/lib/approvals";
import { canApproveInvoices, canManageCustody, EMERGENCY_LINE, lineTotals } from "@/lib/finance";
import type { Committee } from "@/lib/team";
import { BudgetBoard } from "@/components/finance/BudgetBoard";
import type { SendSource } from "@/components/finance/CustodyParts";

export const metadata: Metadata = { title: "الميزانية والمصروفات" };

export default async function ProjectBudgetPage({ params, searchParams }: PageProps<"/projects/[id]/budget">) {
  const { id } = await params;
  const { inv, upload } = await searchParams;
  const [user, project, { members }, { head, lines, invoices, sums }, moves, custody, rules] = await Promise.all([
    getCurrentUser(), getProject(id), getTeam(id), getBudget(id), listMoves(id), getCustody(id), getRules(),
  ]);
  const p = project!;
  const locked = isLocked(p);
  const editor = canWriteProject(user.id, user.assignments, p);
  const pm = isPMIn(user.assignments, p.section);
  const mine = new Set(members.filter((m) => m.user_id === user.id).map((m) => m.committee as Committee));
  const totals = lineTotals(lines, invoices, sums);
  const spendable = locked ? [] : totals.filter((l) => editor || (l.committee !== null && mine.has(l.committee))).map((l) => l.id);

  // المناقلة: حسب صلاحيات الاعتماد (الطوارئ لها قاعدتها)، ولا يعتمد أحد ما طلبه بنفسه عدا مدير المشاريع
  const decidableMoves = moves
    .filter((m) => m.status === "pending" &&
      canDecideMove(user.assignments, p, rules, m, totals.find((l) => l.id === m.from_line)?.name === EMERGENCY_LINE, user.id))
    .map((m) => m.id);

  // من أين يحوّل: عهدته في المشروع، أو عهدة المرحلة لقائدها، أو الخزينة للمحاسب ومدير المشاريع
  const own = editor || custody.accounts.some((a) => a.holder_id === user.id) ? await myAccounts(user.id) : [];
  const sources: SendSource[] = locked ? [] : [
    ...own.filter((a) => a.project_id === id && a.balance > 0).map((a) => ({ key: "p", source: "own" as const, fromProject: id, label: "عهدتي في المشروع", available: a.balance })),
    ...(editor ? own.filter((a) => a.project_id === null && a.balance > 0).map((a) => ({ key: "s", source: "own" as const, fromProject: null, label: "عهدة المرحلة", available: a.balance })) : []),
    ...(canManageCustody(user) ? [{ key: "o", source: "org" as const, fromProject: null, label: "الخزينة", available: null }] : []),
  ];
  const recipients = sources.length ? await custodyRecipients(id) : [];

  return (
    <BudgetBoard
      projectId={id}
      projectName={p.name}
      head={head}
      lines={totals}
      invoices={invoices}
      userId={user.id}
      canEdit={editor}
      open={!locked && (head?.status !== "final" || pm)}
      canDecide={!locked && (canApproveInvoices(user) || stageApprovesInvoices(user.assignments, p, rules))}
      accountant={user.roles.includes("accountant")}
      spendable={spendable}
      committees={p.active_committees}
      initialInv={typeof inv === "string" ? inv : undefined}
      initialUpload={upload === "1"}
      moves={moves}
      decidableMoves={decidableMoves}
      accounts={custody.accounts}
      transfers={custody.transfers}
      sendSources={sources}
      recipients={recipients}
    />
  );
}
