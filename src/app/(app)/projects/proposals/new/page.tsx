import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { listProjectTypes } from "@/lib/data/proposals";
import { WRITER_ROLES } from "@/lib/proposals";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { ProposalForm } from "@/components/proposals/ProposalForm";
import { getRules } from "@/lib/data/approvals";
import { ruleFor } from "@/lib/approvals";

export const metadata: Metadata = { title: "مقترح مشروع جديد" };

export default async function NewProposalPage() {
  const user = await getCurrentUser();
  if (!user.roles.some((r) => WRITER_ROLES.includes(r))) return <Forbidden title="مقترح مشروع جديد" />;
  const types = (await listProjectTypes()).filter((t) => t.active);
  const scoped = user.assignments.find((a) => a.section) ?? user.assignments[0];
  return (
    <PageBody>
      <TitleTile crumb="المشاريع / مقترح جديد" title="مقترح مشروع جديد" meta={<span>البطاقة والميزانية التقديرية إلزاميتان</span>} />
      <ProposalForm
        skipTop={ruleFor(await getRules(), "proposal_chain", null) === "skip_top"}
        types={types}
        assignments={user.assignments}
        initial={{
          section: scoped?.section ?? "boys",
          stage_level: scoped?.stage_level ?? "primary",
          type_id: null,
          name: "",
          starts_on: null,
          ends_on: null,
          meetings_count: null,
          target_count: null,
          weekly_assignments: false,
          idea: "",
          goals: "",
          budget: [],
          attachments: [],
        }}
      />
    </PageBody>
  );
}
