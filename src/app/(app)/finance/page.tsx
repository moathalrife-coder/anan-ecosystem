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

const LABEL = NAV.find((n) => n.key === "finance")!.label;
export const metadata: Metadata = { title: LABEL };

/** المالية: طابور المحاسب، والاسترداد، والعهد عبر المشاريع (التقارير في الدفعة التالية) */
export default async function FinancePage() {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "finance", user.grants) && !user.grants.includes("approve_invoices")) return <Forbidden title={LABEL} />;
  const manage = canManageCustody(user);
  const [{ queue, recent, remaining }, custody, reimburse, recipients] = await Promise.all([
    getInvoiceQueue(), getCustody(), manage ? listReimbursements() : Promise.resolve([]), manage ? custodyRecipients(null) : Promise.resolve([]),
  ]);
  return (
    <PageBody gap="gap-8">
      <TitleTile title={LABEL} meta={<span>كل ما يحتاج قراراً مالياً عبر المشاريع</span>} />
      <InvoiceQueue queue={queue} recent={recent} remaining={remaining} canDecide={canApproveInvoices(user)} today={riyadhToday()} userId={user.id}
        reimburse={reimburse} accounts={custody.accounts} transfers={custody.transfers} canManage={manage} recipients={recipients} />
    </PageBody>
  );
}
