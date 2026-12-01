import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { canSeeNav, NAV, type Section } from "@/lib/roles";
import { listProjects } from "@/lib/data/projects";
import { getKnowledge } from "@/lib/data/knowledge";
import { canWriteProject } from "@/lib/proposals";
import { REC_CATEGORIES } from "@/lib/meetings";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { KnowledgeBoard } from "@/components/knowledge/KnowledgeBoard";

const TITLE = NAV.find((n) => n.key === "knowledge")!.label;
export const metadata: Metadata = { title: TITLE };

const LEADS = ["project_manager", "stage_leader", "project_leader", "top_management"];

export default async function KnowledgePage({ searchParams }: PageProps<"/knowledge">) {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "knowledge", user.grants)) return <Forbidden title={TITLE} />;
  const sp = await searchParams;
  const [data, projects] = await Promise.all([getKnowledge(), listProjects()]);
  const sections = (["boys", "girls"] as Section[]).filter((s) =>
    user.assignments.some((a) => LEADS.includes(a.role) && (a.section === null || a.section === s)));
  const pmSections = (["boys", "girls"] as Section[]).filter((s) =>
    user.assignments.some((a) => a.role === "project_manager" && (a.section === null || a.section === s)));
  const mine = projects
    .filter((p) => p.status === "active" && canWriteProject(user.id, user.assignments, p))
    .map((p) => ({ id: p.id, name: p.name, section: p.section }));
  return (
    <PageBody gap="gap-8">
      <TitleTile title="المعرفة" meta={<span>ما تعلمناه من كل مشروع، ليستفيد منه المشروع القادم</span>} />
      <KnowledgeBoard
        {...data}
        categories={data.categories.length ? data.categories : REC_CATEGORIES}
        addSections={sections}
        pmSections={pmSections}
        myProjects={mine}
        canPeople={canSeeNav(user.activeRole, "people", user.grants)}
        canTemplates={user.roles.includes("project_manager") || user.grants.includes("edit_templates")}
        userId={user.id}
        initial={sp.s === "projects" || sp.s === "seasons" || sp.s === "libs" ? sp.s : "recs"}
      />
    </PageBody>
  );
}
