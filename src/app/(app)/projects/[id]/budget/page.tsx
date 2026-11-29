import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getTeam } from "@/lib/data/team";
import { getBudget } from "@/lib/data/finance";
import { getCurrentUser } from "@/lib/auth/session";
import { canEditProject, isPMIn } from "@/lib/proposals";
import { canApproveInvoices, lineTotals } from "@/lib/finance";
import type { Committee } from "@/lib/team";
import { BudgetBoard } from "@/components/finance/BudgetBoard";

export const metadata: Metadata = { title: "الميزانية والمصروفات" };

export default async function ProjectBudgetPage({ params, searchParams }: PageProps<"/projects/[id]/budget">) {
  const { id } = await params;
  const { inv } = await searchParams;
  const [user, project, { members }, { head, lines, invoices }] = await Promise.all([getCurrentUser(), getProject(id), getTeam(id), getBudget(id)]);
  const p = project!;
  const editor = canEditProject(user.id, user.assignments, p);
  const mine = new Set(members.filter((m) => m.user_id === user.id).map((m) => m.committee as Committee));
  const totals = lineTotals(lines, invoices);
  const spendable = totals.filter((l) => editor || (l.committee !== null && mine.has(l.committee))).map((l) => l.id);
  return (
    <BudgetBoard
      projectId={id}
      head={head}
      lines={totals}
      invoices={invoices}
      userId={user.id}
      canEdit={editor}
      open={head?.status !== "final" || isPMIn(user.assignments, p.section)}
      canDecide={canApproveInvoices(user)}
      spendable={spendable}
      committees={p.active_committees}
      initialInv={typeof inv === "string" ? inv : undefined}
    />
  );
}
