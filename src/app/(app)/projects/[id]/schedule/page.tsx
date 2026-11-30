import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getSchedule } from "@/lib/data/schedule";
import { getCurrentUser } from "@/lib/auth/session";
import { canWriteProject } from "@/lib/proposals";
import { ScheduleBoard } from "@/components/schedule/ScheduleBoard";

export const metadata: Metadata = { title: "الجدول" };

export default async function SchedulePage({ params }: PageProps<"/projects/[id]/schedule">) {
  const { id } = await params;
  const [user, project, data] = await Promise.all([getCurrentUser(), getProject(id), getSchedule(id)]);
  const p = project!;
  return (
    <ScheduleBoard
      projectId={p.id}
      data={data}
      canEdit={canWriteProject(user.id, user.assignments, p)}
      active={p.active_committees}
      expectedMeetings={p.meetings_count}
      startsOn={p.starts_on}
      endsOn={p.ends_on}
      locked={data.schedule.sent_version > 0 && p.status === "active"}
    />
  );
}
