import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { getInvoiceQueue } from "@/lib/data/finance";
import { NAV, canSeeNav } from "@/lib/roles";
import { canApproveInvoices } from "@/lib/finance";
import { riyadhToday } from "@/lib/team";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { InvoiceQueue } from "@/components/finance/InvoiceQueue";

const LABEL = NAV.find((n) => n.key === "finance")!.label;
export const metadata: Metadata = { title: LABEL };

/** المالية: طابور المحاسب عبر المشاريع (العهد والمناقلات والتقارير تأتي في الدفعتين التاليتين) */
export default async function FinancePage() {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "finance", user.grants) && !user.grants.includes("approve_invoices")) return <Forbidden title={LABEL} />;
  const { queue, recent, remaining } = await getInvoiceQueue();
  return (
    <PageBody gap="gap-8">
      <TitleTile title={LABEL} meta={<span>كل ما يحتاج قراراً مالياً عبر المشاريع</span>} />
      <InvoiceQueue queue={queue} recent={recent} remaining={remaining} canDecide={canApproveInvoices(user)} today={riyadhToday()} />
    </PageBody>
  );
}
