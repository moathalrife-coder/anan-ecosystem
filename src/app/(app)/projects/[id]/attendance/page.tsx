import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getField } from "@/lib/data/attendance";
import { getCurrentUser } from "@/lib/auth/session";
import { canWriteProject } from "@/lib/proposals";
import { riyadhToday } from "@/lib/team";
import { riyadhMinutes } from "@/lib/attendance";
import { FieldBoard } from "@/components/attendance/FieldBoard";

export const metadata: Metadata = { title: "الحضور" };

export default async function AttendancePage({ params, searchParams }: PageProps<"/projects/[id]/attendance">) {
  const { id } = await params;
  const sp = await searchParams;
  const [user, project] = await Promise.all([getCurrentUser(), getProject(id)]);
  const p = project!;
  const data = await getField(id, user.id);
  const today = riyadhToday();
  const editor = canWriteProject(user.id, user.assignments, p);

  // اللقاء الافتراضي: المطلوب، ثم لقاء اليوم، ثم آخر لقاء سابق لم يُنهَ، ثم آخر سابق، ثم أقرب قادم
  const ms = data.meetings;
  const past = ms.filter((m) => m.meeting_date <= today);
  const initial =
    ms.find((m) => m.id === sp.m) ?? ms.find((m) => m.meeting_date === today) ??
    [...past].reverse().find((m) => !m.held_at) ?? past.at(-1) ?? ms.find((m) => m.meeting_date > today) ?? null;

  return (
    <FieldBoard
      projectId={id}
      projectName={p.name}
      {...data}
      userId={user.id}
      canManage={editor && p.status === "active"}
      canReopen={editor}
      active={p.status === "active"}
      today={today}
      nowMin={riyadhMinutes(new Date())}
      initialMeeting={initial?.id ?? null}
    />
  );
}
