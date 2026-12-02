import { Icon } from "@/components/ui/Icon";
import { AnanLogo, AnanSymbol } from "@/components/brand/AnanLogo";
import { DropMenu } from "./DropMenu";
import { SuggestButton } from "@/components/suggestions/SuggestButton";
import { HelpButton } from "@/components/guide/HelpButton";
import { NavList } from "./Rail";
import Link from "next/link";
import { markAllNotificationsRead, setActiveRole, signOut } from "@/app/(app)/actions";
import type { Notice } from "@/lib/data/notifications";
import { formatDateTime } from "@/lib/format";
import { ROLE_LABEL, describeAssignment, type NavItem } from "@/lib/roles";
import type { CurrentUser } from "@/lib/auth/session";

const onNavyBtn =
  "inline-flex items-center justify-center gap-2 min-h-10 rounded-full text-white font-semibold text-[14px]";

function RoleItems({ user }: { user: CurrentUser }) {
  return (
    <>
      <p className="m-0 px-3 pt-1 pb-2 text-[13px] text-muted">اعرض المنظومة بصفة:</p>
      {user.roles.map((r) => (
        <form key={r} action={setActiveRole}>
          <input type="hidden" name="role" value={r} />
          <button
            type="submit"
            aria-pressed={r === user.activeRole}
            className={`w-full flex items-center gap-2.5 px-3 min-h-11 rounded-[12px] text-[15px] text-start cursor-pointer ${
              r === user.activeRole ? "bg-blue-tint text-blue font-semibold" : "hover:bg-blue/5"
            }`}
          >
            <Icon name={r === user.activeRole ? "check" : "user"} size={18} />
            {ROLE_LABEL[r]}
          </button>
        </form>
      ))}
    </>
  );
}

export function Header({
  user,
  nav,
  notices = { items: [], unread: 0 },
}: {
  user: CurrentUser;
  nav: NavItem[];
  notices?: { items: Notice[]; unread: number };
}) {
  const initial = user.fullName.trim().charAt(0) || "؟";
  // الدليل يشرح الإجراءات الداخلية، فلا يظهر لجهة التصميم الخارجية وحدها
  const guide = !(user.roles.length > 0 && user.roles.every((r) => r === "design_vendor"));
  return (
    <header className="no-print max-w-[1416px] mx-auto bg-primary rounded-full h-16 px-3 sm:px-5 shadow-[var(--shadow-card)] flex items-center gap-3 sm:gap-4 text-white">
      {/* زر القائمة: تحت 560px فقط */}
      <DropMenu
        className="sm:hidden"
        summaryLabel="القائمة الرئيسية"
        summaryClassName={`${onNavyBtn} w-11 h-11`}
        summary={<Icon name="menu" size={24} />}
        panelClassName="start-0 w-[min(320px,calc(100vw-24px))] max-h-[75dvh] overflow-y-auto"
      >
        <NavList items={nav} />
        {user.roles.length > 1 && (
          <div className="border-t border-line mt-1 pt-1">
            <RoleItems user={user} />
          </div>
        )}
      </DropMenu>

      <Link href="/" aria-label="عنان، الرئيسية" className="flex items-center gap-3 flex-none no-underline">
        <AnanSymbol height={22} tone="reverse" label={null} className="sm:hidden" />
        <AnanLogo layout="horizontal" height={34} tone="reverse" label={null} className="hidden sm:block" />
        <span className="hidden md:inline text-[13px] text-on-navy border-s border-white/20 ps-3">منظومة إدارة المشاريع</span>
      </Link>

      <div className="ms-auto flex items-center gap-2 sm:gap-3">
        {user.roles.length > 0 && (
          <DropMenu
            className="hidden sm:block"
            summaryLabel="تبديل الدور"
            summaryClassName={`${onNavyBtn} px-4 bg-white/10 border border-white/20 hover:bg-white/15`}
            summary={
              <>
                <Icon name="user" size={20} />
                {user.activeRole ? ROLE_LABEL[user.activeRole] : "بدون دور"}
                {user.roles.length > 1 && <Icon name="chevron-down" size={16} />}
              </>
            }
            panelClassName="end-0 min-w-[240px]"
          >
            {user.roles.length > 1 ? (
              <RoleItems user={user} />
            ) : (
              <p className="m-0 px-3 py-2 text-[14px] text-muted">لديك دور واحد. يضيف مدير المشاريع الأدوار من الإعدادات.</p>
            )}
          </DropMenu>
        )}

        {guide && <HelpButton />}
        <SuggestButton />

        <DropMenu
          summaryLabel={notices.unread ? `الإشعارات، ${notices.unread} غير مقروء` : "الإشعارات"}
          summaryClassName={`${onNavyBtn} w-10 hover:bg-white/10 relative`}
          summary={
            <>
              <Icon name="bell" size={22} />
              {notices.unread > 0 && (
                <span aria-hidden className="absolute top-0.5 end-0 min-w-[18px] h-[18px] px-1 rounded-full bg-orange text-navy text-[11px] font-bold inline-flex items-center justify-center">
                  {notices.unread > 9 ? "+9" : notices.unread}
                </span>
              )}
            </>
          }
          panelClassName="end-0 w-[min(340px,calc(100vw-24px))] max-h-[70dvh] overflow-y-auto max-sm:fixed max-sm:inset-x-3 max-sm:top-[84px] max-sm:w-auto"
        >
          <div className="flex items-center justify-between gap-2 px-3 pt-1 pb-1">
            <p className="m-0 font-semibold text-[15px]">الإشعارات</p>
            {notices.unread > 0 && (
              <form action={markAllNotificationsRead}>
                <button type="submit" className="min-h-10 px-2 text-[13px] font-semibold text-blue cursor-pointer hover:underline">
                  تعليم الكل مقروءاً
                </button>
              </form>
            )}
          </div>
          {notices.items.length === 0 ? (
            <p className="m-0 px-3 pb-2 text-[14px] leading-[22px] text-muted">لا إشعارات جديدة. تصلك هنا التكليفات والاعتمادات.</p>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {notices.items.map((n) => {
                const inner = (
                  <>
                    <span className={`w-2 h-2 mt-2 rounded-full flex-none ${n.read_at ? "bg-transparent" : "bg-orange"}`} aria-hidden />
                    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span className={`text-[14px] leading-[21px] ${n.read_at ? "" : "font-semibold"}`}>{n.title}</span>
                      {n.body && <span className="text-[13px] text-muted line-clamp-2">{n.body}</span>}
                      <span className="text-[12px] text-muted">{formatDateTime(n.created_at)}</span>
                    </span>
                  </>
                );
                const cls = "flex gap-2.5 px-3 py-2.5 rounded-[12px] text-navy no-underline";
                return (
                  <li key={n.id}>
                    {n.href ? (
                      <Link href={n.href} className={`${cls} hover:bg-blue/5 hover:text-navy`}>
                        {inner}
                      </Link>
                    ) : (
                      <div className={cls}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </DropMenu>

        <DropMenu
          summaryLabel="حسابي"
          summaryClassName="w-10 h-10 rounded-full bg-accent-tint text-navy inline-flex items-center justify-center font-semibold text-[15px]"
          summary={<span aria-hidden>{initial}</span>}
          panelClassName="end-0 w-[min(300px,calc(100vw-24px))] max-sm:fixed max-sm:inset-x-3 max-sm:top-[84px] max-sm:w-auto"
        >
          <div className="px-3 pt-1 pb-2 flex flex-col gap-1">
            <span className="font-semibold text-[15px]">{user.fullName}</span>
            <span className="text-[13px] text-muted" dir="ltr" style={{ textAlign: "right" }}>{user.email}</span>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {user.assignments.map((a, i) => (
                <span key={i} className="inline-flex items-center min-h-7 px-2.5 rounded-full text-[12.5px] font-semibold bg-page">
                  {describeAssignment(a)}
                </span>
              ))}
            </div>
          </div>
          {guide && (
            <Link href="/me" className="flex items-center gap-2.5 px-3 min-h-11 rounded-[12px] text-[15px] text-navy no-underline hover:bg-blue/5 hover:text-navy border-t border-line">
              <Icon name="lock" size={20} />
              بياناتي
            </Link>
          )}
          {guide && (
            <Link href="/guide" className="flex items-center gap-2.5 px-3 min-h-11 rounded-[12px] text-[15px] text-navy no-underline hover:bg-blue/5 hover:text-navy border-t border-line">
              <Icon name="book" size={20} />
              دليل المنظومة
            </Link>
          )}
          <Link href="/suggestions" className="flex items-center gap-2.5 px-3 min-h-11 rounded-[12px] text-[15px] text-navy no-underline hover:bg-blue/5 hover:text-navy border-t border-line">
            <Icon name="idea" size={20} />
            اقتراحاتي
          </Link>
          <form action={signOut} className="border-t border-line pt-1">
            <button type="submit" className="w-full flex items-center gap-2.5 px-3 min-h-11 rounded-[12px] text-[15px] text-start cursor-pointer hover:bg-danger-bg hover:text-danger">
              <Icon name="logout" size={20} />
              تسجيل الخروج
            </button>
          </form>
        </DropMenu>
      </div>
    </header>
  );
}
