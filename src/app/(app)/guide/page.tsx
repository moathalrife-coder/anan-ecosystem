import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { getGuide } from "@/lib/data/guide";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { GuideBoard } from "@/components/guide/GuideBoard";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "الدليل" };

export default async function GuidePage() {
  const user = await getCurrentUser();
  // ماي اي (جهة خارجية) لا يرى شرح الإجراءات الداخلية
  if (user.roles.length > 0 && user.roles.every((r) => r === "design_vendor")) notFound();
  const { title, sections } = await getGuide();
  return (
    <PageBody>
      <TitleTile title={title} meta={<span>كيف تعمل كل صفحة، ولماذا صُمّمت هكذا. يتحدّث مع كل ميزة جديدة.</span>} />
      <GuideBoard sections={sections} />
    </PageBody>
  );
}
