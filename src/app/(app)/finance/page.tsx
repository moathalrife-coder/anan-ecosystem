import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { custodyRecipients, getCustody, getInvoiceQueue, listReimbursements } from "@/lib/data/finance";
import { NAV, canSeeNav } from "@/lib/roles";
import { canApproveInvoices, canManageCustody } from "@/lib/finance";
import { riyadhToday } from "@/lib/team";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { InvoiceQueue } from "@/components/finance/InvoiceQueue";
import { FinanceProjects, FinanceReports } from "@/components/finance/FinanceOverview";
import { REPORTS, financeProjects } from "@/lib/data/financeReports";
import { getRules } from "@/lib/data/approvals";
import { stageApprovesInvoices } from "@/lib/approvals";

const LABEL = NAV.find((n) => n.key === "finance")!.label;
export const metadata: Metadata = { title: LABEL };

/** المالية: طابور المحاسب، والاسترداد، والمشاريع، والعهد عبر المشاريع، والتقارير */
export default async function FinancePage() {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "finance", user.grants) && !user.grants.includes("approve_invoices")) return <Forbidden title={LABEL} />;
  const manage = canManageCustody(user);
  const [{ queue, recent, remaining }, custody, reimburse, recipients, projects, rules] = await Promise.all([
    getInvoiceQueue(), getCustody(), manage ? listReimbursements() : Promise.resolve([]), manage ? custodyRecipients(null) : Promise.resolve([]), financeProjects(), getRules(),
  ]);
  const canDecide = canApproveInvoices(user);
  // مشاريع يعتمد فواتيرها قائد المرحلة حسب صلاحيات الاعتماد
  const stageProjects = canDecide ? [] : projects.filter((p) => stageApprovesInvoices(user.assignments, p, rules)).map((p) => p.id);
  const reports = Object.entries(REPORTS).map(([kind, r]) => ({ kind, name: r.name, icon: r.icon, desc: r.desc }));
  return (
    <PageBody gap="gap-8">
      <TitleTile title={LABEL} meta={<span>كل ما يحتاج قراراً مالياً عبر المشاريع</span>} />
      <InvoiceQueue queue={queue} recent={recent} remaining={remaining} canDecide={canDecide} accountant={user.roles.includes("accountant")} stageProjects={stageProjects} today={riyadhToday()} userId={user.id}
        reimburse={reimburse} accounts={custody.accounts} transfers={custody.transfers} canManage={manage} recipients={recipients}
        projects={<FinanceProjects projects={projects} order={3} />} reports={<FinanceReports reports={reports} order={6} />} />
    </PageBody>
  );
}
