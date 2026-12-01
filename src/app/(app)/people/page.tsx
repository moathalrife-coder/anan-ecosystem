import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { canSeeNav } from "@/lib/roles";
import { getDirectory, getEvalAccess, listStaff } from "@/lib/data/team";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { PeopleDirectory } from "@/components/team/PeopleDirectory";
import { EvalAccessManager } from "@/components/team/EvalAccess";

export const metadata: Metadata = { title: "الأشخاص والفرق" };

export default async function PeoplePage() {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "people", user.grants)) return <Forbidden title="الأشخاص والفرق" />;
  const pm = user.roles.includes("project_manager") && !user.impersonating;
  const [people, grants, staff] = await Promise.all([getDirectory(null), getEvalAccess(), pm ? listStaff() : Promise.resolve([])]);
  // التقييمات سرية: للإدارة العليا ومدير المشاريع، ولمن مُنح رؤيتها
  const seesRatings = user.roles.includes("project_manager") || user.roles.includes("top_management") || grants.some((g) => g.grantee_id === user.id);
  return (
    <PageBody>
      <TitleTile crumb="الأشخاص والفرق" title="دليل المشرفين" meta={<span>{people.length} في الدليل · للاختيار عند تشكيل فرق المشاريع</span>} />
      <PeopleDirectory people={people} canEdit={user.roles.includes("project_manager")} seesRatings={seesRatings} />
      {pm && <EvalAccessManager grants={grants} staff={staff} people={people} />}
    </PageBody>
  );
}
