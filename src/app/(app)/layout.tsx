import { Header } from "@/components/shell/Header";
import { Rail } from "@/components/shell/Rail";
import { ImpersonationBanner } from "@/components/shell/ImpersonationBanner";
import { getCurrentUser } from "@/lib/auth/session";
import { navFor } from "@/lib/roles";
import { getNotifications } from "@/lib/data/notifications";
import { TourProvider } from "@/components/tour/Tour";
import { Live } from "@/components/shell/Live";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  const nav = navFor(user.activeRole, user.grants);
  const notices = await getNotifications().catch(() => ({ items: [], unread: 0 }));
  // الدليل والجولة لا يظهران لجهة التصميم الخارجية وحدها
  const guide = !(user.roles.length > 0 && user.roles.every((r) => r === "design_vendor"));
  return (
    <TourProvider enabled={guide}>
    <div className="min-h-dvh p-3 box-border">
      <ImpersonationBanner user={user} />
      <Live userId={user.id} />
      <Header user={user} nav={nav} notices={notices} />
      <div className="max-w-[1416px] mx-auto mt-4 flex gap-4 items-start">
        <Rail items={nav} />
        <div className="flex-1 min-w-0 flex gap-4 items-start">{children}</div>
      </div>
    </div>
    </TourProvider>
  );
}
