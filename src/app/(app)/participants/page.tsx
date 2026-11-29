import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { NAV, canSeeNav } from "@/lib/roles";
import { listProjects } from "@/lib/data/projects";
import { participantsOverview } from "@/lib/data/participants";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { ParticipantsOverview, type OverviewProject } from "@/components/participants/ParticipantsOverview";

const LABEL = NAV.find((n) => n.key === "participants")!.label;
export const metadata: Metadata = { title: LABEL };

export default async function Page() {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "participants", user.grants)) return <Forbidden title={LABEL} />;
  const [rows, projects] = await Promise.all([participantsOverview(), listProjects()]);
  const by = new Map<string, OverviewProject>();
  for (const pr of projects) {
    if (pr.status !== "active") continue;
    by.set(pr.id, { id: pr.id, name: pr.name, active: 0, confirmed: 0, pending: 0, withdrawn: 0, target: pr.target_count ?? 0 });
  }
  for (const r of rows) {
    const o = by.get(r.project_id);
    if (!o) continue;
    if (r.status === "withdrawn") o.withdrawn++;
    else {
      o.active++;
      if (r.pay === "pending") o.pending++; else o.confirmed++;
    }
  }
  const list = [...by.values()].filter((p) => p.active + p.withdrawn > 0 || rows.length === 0 || p.target > 0)
    .sort((a, b) => b.active - a.active);
  const total = list.reduce((s, p) => s + p.active, 0);
  return (
    <PageBody>
      <TitleTile title={LABEL} meta={<span>{total ? `المسجلون الآن: ${total}` : "المسجلون في مشاريعك"}</span>} />
      <ParticipantsOverview projects={list}
        people={rows.map((r) => ({ id: r.id, name: r.name, age: r.age, pay: r.pay, withdrawn: r.status === "withdrawn", project_id: r.project_id, project: r.project?.name ?? "" }))} />
    </PageBody>
  );
}
