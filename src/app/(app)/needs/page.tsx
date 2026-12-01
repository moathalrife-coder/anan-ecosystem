import type { Metadata } from "next";
import { arCount } from "@/lib/marketing";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { canSeeNav, NAV } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { listProjects } from "@/lib/data/projects";
import { getStock, listDesigns, listNeeds } from "@/lib/data/needs";
import { canWriteProject } from "@/lib/proposals";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { NeedsBoard } from "@/components/needs/NeedsBoard";
import { DesignsBoard } from "@/components/needs/DesignsBoard";
import { WarehouseCard } from "@/components/needs/WarehouseCard";

const TITLE = NAV.find((n) => n.key === "needs")!.label;
export const metadata: Metadata = { title: TITLE };

type Tab = "needs" | "warehouse" | "designs";

export default async function NeedsPage({ searchParams }: PageProps<"/needs">) {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "needs", user.grants)) return <Forbidden title={TITLE} />;
  const sp = await searchParams;
  const vendor = user.activeRole === "design_vendor";
  const keeper = user.activeRole === "warehouse_manager";
  const tabs: { key: Tab; label: string }[] = vendor
    ? [{ key: "designs", label: "طلبات التصميم" }]
    : [{ key: "needs", label: "الاحتياجات" }, { key: "warehouse", label: "المستودع" }, ...(keeper ? [] : [{ key: "designs" as Tab, label: "طلبات التصميم" }])];
  const tab: Tab = tabs.find((t) => t.key === sp.tab)?.key ?? tabs[0].key;
  const admin = user.roles.includes("project_manager") || user.roles.includes("top_management");

  let body: React.ReactNode;
  if (tab === "designs") {
    const designs = await listDesigns();
    const open = designs.filter((d) => !d.cancelled && d.status < (d.printed ? 5 : 3)).length;
    body = (
      <>
        {vendor && <p className="m-0 text-[14px] text-muted">{open ? `${arCount(open, ["طلب مفتوح واحد", "طلبان مفتوحان", "طلبات مفتوحة", "طلباً مفتوحاً"])}.` : "لا طلبات مفتوحة."} ابدأ الطلب، وارفع النسخة، ثم أرسلها للاعتماد.</p>}
        <DesignsBoard designs={designs} canRequest={false} canApprove={[]} isVendor={vendor} showProject openId={typeof sp.d === "string" ? sp.d : undefined} />
      </>
    );
  } else if (tab === "warehouse") {
    body = <WarehouseCard stock={await getStock()} canManage={keeper || admin} />;
  } else {
    const supabase = await createClient();
    const [needs, stock, projects, logi] = await Promise.all([
      listNeeds(), getStock(), listProjects(),
      supabase.from("team_members").select("project_id").eq("user_id", user.id).eq("committee", "logistics"),
    ]);
    const processable = user.roles.includes("warehouse_manager") ? ("all" as const)
      : [...new Set([...projects.filter((p) => canWriteProject(user.id, user.assignments, p)).map((p) => p.id), ...(logi.data ?? []).map((x) => x.project_id as string)])];
    body = <NeedsBoard mode="global" needs={needs} stock={stock} processable={processable} />;
  }

  return (
    <PageBody>
      <TitleTile title={TITLE} meta={<span>{vendor ? "طلبات التصميم من كل المشاريع" : "احتياجات المشاريع، والمستودع، وطلبات التصميم"}</span>} />
      {tabs.length > 1 && (
        <nav aria-label="أقسام الاحتياجات" className="flex gap-1 bg-blue-tint rounded-[12px] p-1 overflow-x-auto">
          {tabs.map((t) => (
            <Link key={t.key} href={`/needs?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined}
              className={`flex-none inline-flex items-center min-h-10 px-3.5 rounded-[9px] text-[14px] font-semibold no-underline ${
                tab === t.key ? "bg-surface text-navy shadow-[0_1px_2px_rgba(15,26,44,.08)]" : "text-muted hover:text-navy"}`}>
              {t.label}
            </Link>
          ))}
        </nav>
      )}
      {body}
    </PageBody>
  );
}
