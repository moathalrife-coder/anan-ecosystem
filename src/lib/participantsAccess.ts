import type { RoleAssignment, GrantKey, Section } from "@/lib/roles";
import type { View } from "@/components/participants/ParticipantsBoard";

/** مرآة صلاحيات القاعدة: ما يراه المستخدم من المشاركين في مشروع (null = لا شيء) */
export function participantsView(o: {
  editor: boolean; assignments: RoleAssignment[]; grants: GrantKey[]; section: Section; food: boolean; supervises: boolean;
}): View | null {
  if (o.editor) return "manage";
  const admin = o.assignments.some((a) => (a.role === "project_manager" || a.role === "top_management") && (a.section === null || a.section === o.section));
  if (admin || o.grants.includes("health_all_projects")) return "full";
  if (o.supervises) return "group";
  if (o.food) return "food";
  return null;
}
