import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getTeam } from "@/lib/data/team";
import { getProjectMedia } from "@/lib/data/media";
import { getCurrentUser } from "@/lib/auth/session";
import { canWriteProject } from "@/lib/proposals";
import { riyadhToday } from "@/lib/team";
import { MediaBoard } from "@/components/media/MediaBoard";

export const metadata: Metadata = { title: "الإعلامية" };

export default async function ProjectMediaPage({ params }: PageProps<"/projects/[id]/media">) {
  const { id } = await params;
  const [user, project, { members }, media] = await Promise.all([getCurrentUser(), getProject(id), getTeam(id), getProjectMedia(id)]);
  const p = project!;
  const editor = canWriteProject(user.id, user.assignments, p);
  const inMedia = members.some((m) => m.user_id === user.id && m.committee === "media");
  return (
    <MediaBoard
      projectId={id}
      {...media}
      canUpload={(editor || inMedia) && p.status === "active"}
      canManage={editor}
      userId={user.id}
      today={riyadhToday()}
    />
  );
}
