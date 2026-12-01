import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getTeam } from "@/lib/data/team";
import { getStock, listDesigns, listNeeds } from "@/lib/data/needs";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { canWriteProject, isLocked } from "@/lib/proposals";
import { formatDate } from "@/lib/format";
import { dayName } from "@/lib/schedule";
import type { Committee } from "@/lib/team";
import { NeedsBoard } from "@/components/needs/NeedsBoard";
import { DesignsBoard } from "@/components/needs/DesignsBoard";

export const metadata: Metadata = { title: "الاحتياجات" };

export default async function ProjectNeedsPage({ params }: PageProps<"/projects/[id]/needs">) {
  const { id } = await params;
  const supabase = await createClient();
  const [user, project, { members }, needs, stock, designs, meetings] = await Promise.all([
    getCurrentUser(), getProject(id), getTeam(id), listNeeds(id), getStock(), listDesigns(id),
    supabase.from("meetings").select("id, meeting_date").eq("project_id", id).order("meeting_date").order("start_min"),
  ]);
  const p = project!;
  const editor = canWriteProject(user.id, user.assignments, p);
  const mine = isLocked(p) ? [] : [...new Set(members.filter((m) => m.user_id === user.id).map((m) => m.committee as Committee))];
  const writable: Committee[] = editor ? p.active_committees : mine;
  const processor = editor || mine.includes("logistics") || (!isLocked(p) && user.roles.includes("warehouse_manager"));
  const meetingOpts = ((meetings.data ?? []) as { id: string; meeting_date: string }[])
    .map((m, k) => ({ id: m.id, label: `اللقاء ${k + 1} · ${dayName(m.meeting_date)} ${formatDate(m.meeting_date)}` }));
  return (
    <>
      <NeedsBoard
        mode="project"
        needs={needs}
        stock={stock}
        meetings={meetingOpts}
        projectId={id}
        committee={writable[0]}
        requestCommittees={writable}
        canCancel={writable}
        processable={processor ? [id] : []}
        logisticsOff={!p.active_committees.includes("logistics")}
      />
      <DesignsBoard designs={designs} meetings={meetingOpts} canRequest={false} canApprove={writable} isVendor={false} />
    </>
  );
}
