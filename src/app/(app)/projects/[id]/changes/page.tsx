import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getChanges } from "@/lib/data/changes";
import { getRules } from "@/lib/data/approvals";
import { getCurrentUser } from "@/lib/auth/session";
import { canWriteProject } from "@/lib/proposals";
import { canDecideChange, changeApprovalText } from "@/lib/changes";
import { ChangesBoard } from "@/components/changes/ChangesBoard";

export const metadata: Metadata = { title: "سجل التغييرات" };

export default async function ProjectChangesPage({ params, searchParams }: PageProps<"/projects/[id]/changes">) {
  const { id } = await params;
  const sp = await searchParams;
  const [user, project, changes, rules] = await Promise.all([getCurrentUser(), getProject(id), getChanges(id), getRules()]);
  const p = project!;
  const editor = canWriteProject(user.id, user.assignments, p);
  const active = p.status === "active";
  const decide = !active ? [] : changes.filter((c) => canDecideChange(user.assignments, p, c, user.id)).map((c) => c.id);
  const focus = typeof sp.c === "string" && changes.some((c) => c.id === sp.c) ? sp.c : null;
  return (
    <ChangesBoard
      projectId={id}
      changes={changes}
      canRecord={editor && active}
      canDecide={decide}
      editor={editor}
      userId={user.id}
      committees={p.active_committees}
      focus={focus}
      approvalText={changeApprovalText(rules, id)}
    />
  );
}
