import type { Metadata } from "next";
import { settingsSection } from "@/lib/settings-guard";
import { getRules } from "@/lib/data/approvals";
import { listProjects } from "@/lib/data/projects";
import { Forbidden } from "@/components/pages/Forbidden";
import { ApprovalRules } from "@/components/settings/ApprovalRules";

export const metadata: Metadata = { title: "صلاحيات الاعتماد" };

export default async function ApprovalsSettingsPage() {
  const ctx = await settingsSection("approvals");
  if (!ctx) return <Forbidden title="صلاحيات الاعتماد" />;
  const [rules, projects] = await Promise.all([getRules(), listProjects()]);
  return (
    <ApprovalRules
      rules={rules}
      projects={projects.filter((p) => p.status !== "proposal").map((p) => ({ id: p.id, name: p.name }))}
      canEdit={ctx.access.canEditApprovals}
    />
  );
}
