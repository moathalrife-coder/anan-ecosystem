import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { canSeeNav } from "@/lib/roles";
import { getDirectory } from "@/lib/data/team";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { PeopleDirectory } from "@/components/team/PeopleDirectory";

export const metadata: Metadata = { title: "الأشخاص والفرق" };

export default async function PeoplePage() {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "people", user.grants)) return <Forbidden title="الأشخاص والفرق" />;
  const people = await getDirectory(null);
  return (
    <PageBody>
      <TitleTile crumb="الأشخاص والفرق" title="دليل المشرفين" meta={<span>{people.length} في الدليل · للاختيار عند تشكيل فرق المشاريع</span>} />
      <PeopleDirectory people={people} canEdit={user.roles.includes("project_manager")} />
    </PageBody>
  );
}
