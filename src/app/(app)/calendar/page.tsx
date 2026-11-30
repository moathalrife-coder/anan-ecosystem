import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { canSeeNav, NAV, type Section } from "@/lib/roles";
import { getCalendar } from "@/lib/data/calendar";
import { monthRange, todayRiyadh, validMonth } from "@/lib/calendar";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { CalendarBoard } from "@/components/calendar/CalendarBoard";

const TITLE = NAV.find((n) => n.key === "calendar")!.label;
export const metadata: Metadata = { title: TITLE };

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "calendar", user.grants)) return <Forbidden title={TITLE} />;
  const sp = await searchParams;
  const today = todayRiyadh();
  const month = validMonth(sp.m) ?? today.slice(0, 7);
  const { from, to } = monthRange(month);
  const items = await getCalendar(from, to);
  const sections = (["boys", "girls"] as Section[]).filter((s) =>
    user.assignments.some((a) => a.role !== "design_vendor" && (a.section === null || a.section === s)));
  return (
    <PageBody gap="gap-8">
      <TitleTile title="التقويم العام" meta={<span>لقاءات كل المشاريع واجتماعاتها والتقويم الدراسي في مكان واحد</span>} />
      <CalendarBoard key={month} month={month} today={today} items={items} sections={sections} />
    </PageBody>
  );
}
