import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { EMPTY_SENSITIVE, readSensitive } from "@/lib/data/sensitive";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { MySensitive } from "@/components/me/MySensitive";

export const metadata: Metadata = { title: "بياناتي" };

export default async function MePage() {
  const user = await getCurrentUser();
  if (!user.activeRole || user.roles.every((r) => r === "design_vendor")) return <Forbidden title="بياناتي" />;
  // الداخل بحساب غيره لا يفتح بيانات صاحب الحساب من هنا (له دليل الأشخاص، والفتح هناك يُسجَّل)
  const data = user.impersonating ? EMPTY_SENSITIVE : ((await readSensitive(await createClient(), user.id)) ?? EMPTY_SENSITIVE);
  return (
    <PageBody gap="gap-8">
      <TitleTile crumb="حسابي" title="بياناتي"
        meta={<span>بياناتك الرسمية للتكليف والتحويلات. محفوظة مشفّرة، ويراها الإدارة العليا ومدير المشاريع ومن يمنحه، وكل فتح لها يُسجَّل.</span>} />
      <MySensitive data={data} locked={user.impersonating} userId={user.id} />
    </PageBody>
  );
}
