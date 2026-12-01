import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { getProject } from "@/lib/data/projects";
import { getSchedule } from "@/lib/data/schedule";
import { getMarketing } from "@/lib/data/card";
import { getTeam } from "@/lib/data/team";
import { ExportButton } from "@/components/export/ExportButton";
import { Icon } from "@/components/ui/Icon";
import { Mark } from "@/components/ui/Mark";
import { buttonClass } from "@/components/ui/Button";
import { formatDate, formatSAR } from "@/lib/format";
import { STAGE_LABEL } from "@/lib/roles";
import { dayName, fmtTime } from "@/lib/schedule";
import { ELEMENTS } from "@/lib/marketing";

export const metadata: Metadata = { title: "الملف التسويقي" };

const SOC: [string, string][] = [["x", "إكس"], ["instagram", "إنستغرام"], ["snapchat", "سناب شات"], ["tiktok", "تيك توك"]];

/* eslint-disable @next/next/no-img-element */
export default async function MarketingPrint({ params }: PageProps<"/projects/[id]/card/print">) {
  const { id } = await params;
  const [project, mk, sched, { members }] = await Promise.all([getProject(id), getMarketing(id), getSchedule(id), getTeam(id)]);
  const p = project!;
  const { file: f, org, photos, missing } = mk;
  const store = f.store_url ?? org.store_url;
  const qr = store ? await QRCode.toString(store, { type: "svg", margin: 0, color: { dark: "#1b2d52", light: "#ffffff" } }) : null;
  const names = new Map<string, string>();
  if (p.leader_id) names.set(p.leader_id, p.leader?.full_name ?? "");
  if (p.stage_leader_id) names.set(p.stage_leader_id, p.stage_leader?.full_name ?? "");
  for (const m of members) if (!names.has(m.user_id)) names.set(m.user_id, m.full_name);
  const socials = SOC.filter(([k]) => org.socials?.[k]).map(([k, l]) => ({ l, v: org.socials[k] }));
  const meetings = sched.meetings;
  const range = meetings.length
    ? `${meetings.length} ${meetings.length > 2 ? "لقاءات" : "لقاء"} · ${formatDate(meetings[0].meeting_date)}${meetings.length > 1 ? ` – ${formatDate(meetings[meetings.length - 1].meeting_date)}` : ""}`
    : null;
  const seats = f.seats ?? p.target_count;

  const foot = <Footer org={org.name} phone={org.contact_phone} socials={socials} />;

  return (
    <div className="mk-doc flex flex-col gap-4">
      {/* الملف يُطبع وحده: بلا رأس المشروع وتبويباته */}
      <style>{"@media print { main > :not(.mk-doc) { display: none !important; } }"}</style>
      <div className="no-print rounded-[16px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-wrap items-center gap-3">
        <Link href={`/projects/${id}/card?sec=mkt`} className={buttonClass("ghost")}><Icon name="back" size={18} />رجوع للملف</Link>
        <span className="flex-1 min-w-[180px] text-[14px] text-muted">
          {missing.length
            ? `معاينة: ناقص ${missing.map((k) => ELEMENTS.find((e) => e.key === k)?.label).join("، ")}.`
            : "التصميم التلقائي بهوية عنان. للحفظ: «تصدير» ثم «حفظ بصيغة PDF»."}
        </span>
        <ExportButton />
      </div>

      <Page foot={foot}>
        <div className="rounded-[16px] bg-navy text-white p-6 sm:p-8 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <Mark size={44} />
            <span className="text-[14px] text-on-navy">{org.name}</span>
          </div>
          <span className="text-[14px] text-on-navy">{STAGE_LABEL[p.stage_level]}{p.type ? ` · ${p.type.name}` : ""}</span>
          <h1 className="m-0 font-display font-bold text-[34px] sm:text-[40px] leading-tight">{p.name}</h1>
          {f.tagline && <p className="m-0 text-[20px] text-accent-text font-semibold">{f.tagline}</p>}
          {range && <span className="text-[15px] text-on-navy-strong">{range}</span>}
        </div>
        {f.goals.length > 0 && (
          <div className="flex flex-col gap-3">
            <H>ماذا سيكسب ابنك؟</H>
            <ul className="m-0 ps-5 flex flex-col gap-2 text-[16px] leading-7">{f.goals.map((g) => <li key={g}>{g}</li>)}</ul>
          </div>
        )}
        {f.activities.length > 0 && (
          <div className="flex flex-col gap-3">
            <H>فقرات البرنامج</H>
            <div className="flex flex-wrap gap-2">
              {f.activities.map((a) => <span key={a} className="px-4 py-2 rounded-full bg-blue-tint text-navy text-[15px] font-semibold">{a}</span>)}
            </div>
          </div>
        )}
      </Page>

      <Page foot={foot}>
        {meetings.length > 0 && (
          <div className="flex flex-col gap-3">
            <H>مواعيد اللقاءات</H>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {meetings.map((m, i) => (
                <div key={m.id} className="rounded-[12px] bg-page px-4 py-3 flex justify-between gap-3 text-[15px]">
                  <span className="font-semibold">اللقاء {i + 1}</span>
                  <span className="text-muted">{dayName(m.meeting_date)} {formatDate(m.meeting_date)} · {fmtTime(m.start_min)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {f.destination?.city && (
          <div className="flex flex-col gap-3">
            <H>الوجهة: {f.destination.city}</H>
            {f.destination.photo && photos[f.destination.photo] && <img src={photos[f.destination.photo]} alt="" className="w-full max-h-[260px] object-cover rounded-[12px]" />}
            {f.destination.note && <p className="m-0 text-[16px] leading-7">{f.destination.note}</p>}
          </div>
        )}
        {f.has_guests && f.guests.length > 0 && (
          <div className="flex flex-col gap-3">
            <H>ضيوف البرنامج</H>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{f.guests.map((g, i) => <Person photos={photos} key={i} name={g.name ?? ""} sub={g.bio} photo={g.photo} />)}</div>
          </div>
        )}
        {f.visits.length > 0 && (
          <div className="flex flex-col gap-3">
            <H>الزيارات</H>
            <div className="grid grid-cols-2 gap-3">
              {f.visits.map((v, i) => (
                <figure key={i} className="m-0 flex flex-col gap-1.5 break-inside-avoid">
                  {v.photo && photos[v.photo] && <img src={photos[v.photo]} alt="" className="w-full h-[140px] object-cover rounded-[12px]" />}
                  <figcaption className="text-[15px] font-semibold">{v.name}{v.note ? <span className="block text-[13px] text-muted font-normal">{v.note}</span> : null}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        )}
        {f.team.length > 0 && (
          <div className="flex flex-col gap-3">
            <H>طاقم البرنامج</H>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {f.team.map((t) => <Person photos={photos} key={t.user_id} name={names.get(t.user_id) ?? ""} sub={[t.role, t.bio].filter(Boolean).join(" · ")} photo={t.photo} />)}
            </div>
          </div>
        )}
      </Page>

      <Page foot={foot} last>
        <div className="flex flex-col gap-3">
          <H>التسجيل</H>
          <div className="rounded-[16px] bg-page p-5 flex flex-wrap items-end gap-x-6 gap-y-2">
            {f.price ? <span className="font-display font-bold text-[34px] text-navy">{formatSAR(Number(f.price))}</span> : <span className="text-muted">السعر يُعلن قريباً</span>}
            {f.old_price && <span className="text-[18px] text-muted line-through">{formatSAR(Number(f.old_price))}</span>}
            {f.old_price && f.discount_until && <span className="text-[15px] text-warning font-semibold">الخصم حتى {formatDate(f.discount_until)}</span>}
          </div>
          <p className="m-0 text-[16px] leading-7">
            {f.reg_from && f.reg_to ? `التسجيل من ${formatDate(f.reg_from)} إلى ${formatDate(f.reg_to)}` : "فترة التسجيل تُعلن قريباً"}
            {seats ? ` · المقاعد محدودة (${seats} مقعداً)` : ""}
          </p>
        </div>
        {f.extras.length > 0 && (
          <div className="flex flex-col gap-3">
            <H>ما يميز البرنامج</H>
            <ul className="m-0 p-0 list-none grid grid-cols-1 sm:grid-cols-2 gap-2">
              {f.extras.map((x, i) => (
                <li key={i} className="rounded-[12px] border border-line px-4 py-3 flex items-start gap-2 text-[15px]">
                  <Icon name="star" size={18} className="text-orange flex-none mt-0.5" />{x.title}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-col sm:flex-row gap-6 items-start rounded-[16px] bg-navy text-white p-6">
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <span className="font-display font-bold text-[22px]">للتسجيل والتواصل</span>
            {org.contact_phone && <span className="text-[18px]"><span dir="ltr">{org.contact_phone}</span></span>}
            {org.whatsapp && <span className="text-[15px] text-on-navy">واتساب: <span dir="ltr">{org.whatsapp}</span></span>}
            {socials.map((s) => <span key={s.l} className="text-[15px] text-on-navy">{s.l}: <span dir="ltr">{s.v}</span></span>)}
            {store && <span dir="ltr" className="text-[13px] text-on-navy break-all">{store}</span>}
          </div>
          <div className="flex flex-col items-center gap-2 flex-none">
            {qr ? (
              <span className="w-[150px] h-[150px] bg-white p-2.5 rounded-[12px] [&>svg]:w-full [&>svg]:h-full" dangerouslySetInnerHTML={{ __html: qr }} />
            ) : (
              <span className="w-[150px] h-[150px] rounded-[12px] border-2 border-dashed border-white/40 text-[13px] text-on-navy inline-flex items-center justify-center text-center p-3">يظهر رمز QR بعد إضافة رابط المتجر</span>
            )}
            <span className="text-[13px] text-on-navy">امسح للتسجيل</span>
          </div>
        </div>
      </Page>
    </div>
  );
}

function Footer({ org, phone, socials }: { org: string; phone: string | null; socials: { l: string; v: string }[] }) {
  return (
    <div className="mt-auto pt-3 border-t-4 border-orange flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[12px] text-muted">
      <span className="font-semibold text-navy">{org}</span>
      <span dir="ltr" className="flex flex-wrap gap-x-3">
        {phone && <span>{phone}</span>}
        {socials.map((s) => <span key={s.l}>{s.v}</span>)}
      </span>
    </div>
  );
}

function Page({ children, last, foot }: { children: ReactNode; last?: boolean; foot: ReactNode }) {
  return (
    <section className={`bg-surface rounded-[16px] shadow-[var(--shadow-card)] print:shadow-none print:rounded-none p-6 sm:p-8 flex flex-col gap-6 min-h-[70vh] print:min-h-[262mm] ${last ? "" : "print:break-after-page"}`}>
      {children}
      {foot}
    </section>
  );
}

function H({ children }: { children: ReactNode }) {
  return (
    <h2 className="m-0 font-display font-bold text-[22px] text-navy flex items-center gap-3"><span className="w-2 h-7 rounded-full bg-orange" aria-hidden />{children}</h2>
  );
}

function Person({ name, sub, photo, photos }: { name: string; sub: string | null; photo: string | null; photos: Record<string, string> }) {
  return (
    <div className="flex items-start gap-3 break-inside-avoid">
      <span className="w-16 h-16 rounded-full bg-blue-tint overflow-hidden flex-none inline-flex items-center justify-center text-blue">
        {photo && photos[photo] ? <img src={photos[photo]} alt="" className="w-full h-full object-cover" /> : <Icon name="user" size={28} />}
      </span>
      <span className="flex flex-col gap-0.5 min-w-0">
        <span className="font-semibold text-[16px]">{name}</span>
        {sub && <span className="text-[14px] text-muted leading-6">{sub}</span>}
      </span>
    </div>
  );
}
