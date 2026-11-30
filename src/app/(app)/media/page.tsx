import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { canSeeNav, NAV } from "@/lib/roles";
import { getMediaHub } from "@/lib/data/media";
import { riyadhToday } from "@/lib/team";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { MediaHub } from "@/components/media/MediaHub";

const TITLE = NAV.find((n) => n.key === "media")!.label;
export const metadata: Metadata = { title: TITLE };

const SCOPE: Record<string, string> = {
  top_management: "كل المشاريع الجارية",
  project_manager: "كل المشاريع الجارية في قسمك",
  stage_leader: "مشاريع مرحلتك الجارية",
  project_leader: "مشاريعك الجارية",
};

export default async function MediaPage() {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "media", user.grants)) return <Forbidden title={TITLE} />;
  const projects = await getMediaHub();
  const lead = user.roles.some((r) => r === "project_manager" || r === "top_management" || r === "stage_leader");
  return (
    <PageBody gap="gap-8">
      <TitleTile title="لوحة الإعلام" meta={<span>{SCOPE[user.activeRole ?? ""] ?? "مشاريعك الجارية"} · المطلوب والمرفوع ونسبة الإنجاز</span>} />
      <MediaHub
        projects={projects}
        today={riyadhToday()}
        canRemind={projects.filter((p) => lead || p.leader_id === user.id).map((p) => p.id)}
      />
    </PageBody>
  );
}
