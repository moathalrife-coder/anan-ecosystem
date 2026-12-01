"use client";

import { stageLarge } from "@/lib/stage";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Section, Surface } from "@/components/ui/Section";
import { Field, FormError, Group, Input, Textarea } from "@/components/settings/form";
import { formatDate, formatSAR } from "@/lib/format";
import { dayName, fmtTime } from "@/lib/schedule";
import {
  ELEMENTS, EXTRA_KINDS, OUTPUTS, arCount, type Crew, type ElKey, type Extra, type Guest, type MarketingFile, type Output, type Visit,
} from "@/lib/marketing";
import type { Org } from "@/lib/data/card";
import { saveMarketing, setMarketingOutput, uploadMarketingPhoto } from "@/app/(app)/projects/[id]/card/actions";
import type { CardFacts, MeetingLite, Person } from "./CardBoard";

type Props = {
  projectId: string;
  facts: CardFacts;
  editable: boolean;
  file: MarketingFile;
  missing: ElKey[];
  trip: boolean;
  photos: Record<string, string>;
  org: Org;
  required: string[];
  people: Person[];
  meetings: MeetingLite[];
  segTitles: string[];
  orgEditable: boolean;
};

export function MarketingSection(p: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<ElKey | "output" | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>(p.photos);
  const f = p.file;
  const close = () => { setOpen(null); setError(null); };

  const applies = (k: ElKey) => k !== "dest" || p.trip;
  const req = ELEMENTS.filter((e) => (e.required || p.missing.includes(e.key)) && applies(e.key));
  const done = req.filter((e) => !p.missing.includes(e.key)).length;
  const ready = p.missing.length === 0;
  const hasContent: Record<ElKey, boolean> = {
    name: !!f.tagline, goals: f.goals.length > 0, acts: f.activities.length > 0, guests: f.has_guests !== null, visits: f.visits.length > 0,
    dest: !!f.destination?.city, dates: p.meetings.length > 0, team: f.team.length > 0, reg: !!f.price, contact: !!p.org.contact_phone, extras: f.extras.length > 0,
  };
  const meta: Record<ElKey, string> = {
    name: f.tagline ?? "العبارة التسويقية ناقصة",
    goals: f.goals.length ? `${arCount(f.goals.length, ["هدف واحد", "هدفان", "أهداف", "هدفاً"])} بلغة ولي الأمر` : "لم تُكتب بعد",
    acts: f.activities.length ? f.activities.slice(0, 3).join("، ") + (f.activities.length > 3 ? "…" : "") : "لم تُختر بعد",
    guests: f.has_guests === false ? "لا يوجد ضيوف" : f.has_guests ? `${arCount(f.guests.length, ["ضيف واحد", "ضيفان", "ضيوف", "ضيفاً"])}${p.missing.includes("guests") ? " · بيانات أو صورة ناقصة" : ""}` : "لم يُحدد بعد",
    visits: f.visits.length ? `${arCount(f.visits.length, ["زيارة واحدة", "زيارتان", "زيارات", "زيارة"])}${p.missing.includes("visits") ? " · صورة ناقصة" : ""}` : "لا توجد زيارات",
    dest: p.trip ? f.destination?.city ?? "الوجهة لم تُكتب" : "تظهر فقط حين يكون المشروع رحلة",
    dates: p.meetings.length ? `${arCount(p.meetings.length, ["لقاء واحد", "لقاءان", "لقاءات", "لقاءً"])} · أولها ${formatDate(p.meetings[0].date)}` : "لا لقاءات في الجدول بعد",
    team: f.team.length ? `${arCount(f.team.length, ["شخص واحد", "شخصان", "أشخاص", "شخصاً"])} في الطاقم${p.missing.includes("team") ? " · صورة أو نبذة ناقصة" : ""}` : "صورة ونبذة لقائد المشروع وقائد المرحلة",
    reg: f.price ? `${formatSAR(Number(f.price))}${f.old_price ? " بعد الخصم" : ""}${f.reg_from ? "" : " · فترة التسجيل ناقصة"}` : "السعر غير محدد",
    contact: p.org.contact_phone ? `${p.org.contact_phone} · ثابتة لكل المشاريع` : "رقم التواصل غير مدخل في الإعدادات",
    extras: f.extras.length ? arCount(f.extras.length, ["إضافة واحدة", "إضافتان", "إضافات", "إضافة"]) : "أي شيء يميز المشروع",
  };
  const state = (k: ElKey): [string, "success" | "warning" | "neutral"] =>
    !applies(k) ? ["لا ينطبق", "neutral"] : p.missing.includes(k) ? ["ناقص", "warning"]
      : ELEMENTS.find((e) => e.key === k)!.required || hasContent[k] ? ["مكتمل", "success"] : ["اختياري", "neutral"];

  const save = (k: ElKey, v: unknown) =>
    start(async () => {
      setError(null);
      const r = await saveMarketing(p.projectId, k, v);
      if (!r.ok) return setError(r.error);
      close();
      router.refresh();
    });
  const upload = async (file: File) => {
    const fd = new FormData();
    fd.set("project", p.projectId);
    fd.set("file", file);
    const staged = await stageLarge(fd, `projects/${p.projectId}/marketing`);
    if (staged) { setError(staged); return null; }
    const r = await uploadMarketingPhoto(fd);
    if (!r.ok) { setError(r.error); return null; }
    setUrls((u) => ({ ...u, [r.data.path]: r.data.url }));
    return r.data.path;
  };
  const ctx: DlgCtx = { ...p, pending, error, urls, upload, save, close };
  const outLabel = OUTPUTS.find((o) => o.key === f.output)?.label;

  return (
    <Section order={0} title="الملف التسويقي" lead="ما يحتاجه ولي الأمر ليقرر التسجيل. اكتماله متطلب لمرحلة التسجيل."
      action={
        <div className="flex flex-wrap gap-2">
          <ButtonLink variant="ghost" href={`/projects/${p.projectId}/card/print`}><Icon name="view" size={16} />معاينة</ButtonLink>
          {p.editable && <Button onClick={() => setOpen("output")}><Icon name="export" size={16} />إخراج الملف</Button>}
        </div>
      }>
      <Surface className="py-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-display font-semibold text-[20px]">{done} من {req.length}</span>
          <span className="text-[14px] text-muted flex-1 min-w-[150px]">عناصر مطلوبة مكتملة</span>
          <Badge tone={ready ? "success" : "warning"}>{ready ? "جاهز للإعلان" : "غير جاهز بعد"}</Badge>
        </div>
        <div className="h-2 rounded-full bg-page overflow-hidden" aria-hidden>
          <div className="h-full rounded-full bg-blue transition-[width]" style={{ width: `${Math.round((done / Math.max(1, req.length)) * 100)}%` }} />
        </div>
        {f.output && <span className="text-[13px] text-muted">طريقة الإخراج: {outLabel}{f.design_request_id ? " · أُرسل طلب التصميم لماي اي" : ""}</span>}
      </Surface>
      {!open && <FormError error={error} />}

      <Surface className="py-1">
        <ul className="m-0 p-0 list-none flex flex-col">
          {ELEMENTS.map((e) => {
            const [st, tone] = state(e.key);
            const clickable = applies(e.key) && (p.editable || e.key === "dates" || e.key === "contact");
            const body = (
              <>
                <span className="w-10 h-10 rounded-[10px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
                  <Icon name={e.icon} size={20} />
                </span>
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="text-[15px] font-semibold">{e.label}</span>
                  <span className="text-[13px] text-muted break-words">{meta[e.key]}</span>
                </span>
                <span className="hidden sm:inline text-[12px] text-muted">{e.source}</span>
                <Badge tone={tone}>{st}</Badge>
              </>
            );
            return (
              <li key={e.key} className={`border-t border-line first:border-t-0 ${applies(e.key) ? "" : "opacity-55"}`}>
                {clickable ? (
                  <button type="button" onClick={() => setOpen(e.key)} className="w-full min-h-16 py-2 flex items-center gap-3 text-start bg-transparent cursor-pointer text-navy rounded-[10px] hover:bg-soft px-1">
                    {body}
                  </button>
                ) : <div className="min-h-16 py-2 flex items-center gap-3 px-1">{body}</div>}
              </li>
            );
          })}
        </ul>
      </Surface>

      {open && open !== "output" && <ElementDialog k={open} c={ctx} />}
      {open === "output" && (
        <OutputDialog file={f} ready={ready} pending={pending} error={error} onClose={close}
          onGo={(mode) => start(async () => {
            setError(null);
            const r = await setMarketingOutput(p.projectId, mode);
            if (!r.ok) return setError(r.error);
            close();
            if (mode === "designer") router.refresh();
            else router.push(`/projects/${p.projectId}/card/print`);
          })} />
      )}
    </Section>
  );
}

// ---------------------------------------------------------------- الحوارات
type DlgCtx = Props & {
  pending: boolean; error: string | null; urls: Record<string, string>;
  upload: (f: File) => Promise<string | null>; save: (k: ElKey, v: unknown) => void; close: () => void;
};

function Foot({ c, onSave }: { c: DlgCtx; onSave?: () => void }) {
  if (!onSave || !c.editable) return <Button variant="ghost" onClick={c.close}>إغلاق</Button>;
  return (
    <>
      <Button variant="ghost" onClick={c.close}>إلغاء</Button>
      <Button onClick={onSave} disabled={c.pending}>{c.pending ? "جارٍ الحفظ…" : "حفظ"}</Button>
    </>
  );
}

function PhotoPick({ path, c, onChange, label = "الصورة" }: { path: string | null; c: DlgCtx; onChange: (p: string | null) => void; label?: string }) {
  const [busy, setBusy] = useState(false);
  const url = path ? c.urls[path] : null;
  return (
    <div className="flex items-center gap-3">
      <span className="w-14 h-14 rounded-[12px] bg-page overflow-hidden flex-none inline-flex items-center justify-center text-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="" className="w-full h-full object-cover" /> : <Icon name="image" size={22} />}
      </span>
      <label className="inline-flex items-center gap-2 min-h-10 px-3 rounded-[12px] border border-line-strong bg-surface text-[14px] font-semibold cursor-pointer">
        <Icon name="upload" size={16} />{busy ? "جارٍ الرفع…" : path ? `تغيير ${label}` : `رفع ${label}`}
        <input type="file" accept="image/*" className="sr-only" disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setBusy(true);
            const r = await c.upload(file);
            setBusy(false);
            if (r) onChange(r);
          }} />
      </label>
      {path && <Button variant="link" onClick={() => onChange(null)}>إزالة</Button>}
    </div>
  );
}

function ListBox({ children, onRemove }: { children: React.ReactNode; onRemove: () => void }) {
  return (
    <div className="rounded-[12px] border border-line p-3 flex flex-col gap-2.5">
      {children}
      <Button variant="link" className="self-start" onClick={onRemove}><Icon name="trash" size={16} />حذف</Button>
    </div>
  );
}

function ElementDialog({ k, c }: { k: ElKey; c: DlgCtx }) {
  const el = ELEMENTS.find((e) => e.key === k)!;
  const f = c.file;
  const shell = (children: React.ReactNode, onSave?: () => void, sub = "الملف التسويقي") => (
    <Modal open onClose={c.close} title={el.label} subtitle={sub} icon={el.icon} size="lg" footer={<Foot c={c} onSave={onSave} />}>
      <FormError error={c.error} />
      {children}
    </Modal>
  );

  if (k === "name") return <NameDlg c={c} shell={shell} />;
  if (k === "goals") return <LinesDlg c={c} shell={shell} k="goals" initial={f.goals.length ? f.goals : c.facts.goals}
    hint="أعد صياغة أهداف المقترح بلغة يفهمها ولي الأمر: ماذا سيكسب ابنه." placeholder="مثال: يتعلم ابنك كيف يقود فريقاً" />;
  if (k === "acts") return <ActsDlg c={c} shell={shell} />;
  if (k === "guests") return <GuestsDlg c={c} shell={shell} />;
  if (k === "visits") return <VisitsDlg c={c} shell={shell} />;
  if (k === "dest") return <DestDlg c={c} shell={shell} />;
  if (k === "team") return <TeamDlg c={c} shell={shell} />;
  if (k === "reg") return <RegDlg c={c} shell={shell} />;
  if (k === "extras") return <ExtrasDlg c={c} shell={shell} />;
  if (k === "dates") {
    return shell(
      c.meetings.length ? (
        <ul className="m-0 p-0 list-none flex flex-col">
          {c.meetings.map((m, i) => (
            <li key={i} className="flex justify-between gap-3 py-2 border-t border-line first:border-t-0 text-[15px]">
              <span className="font-semibold">اللقاء {i + 1}</span>
              <span className="text-muted">{dayName(m.date)} {formatDate(m.date)} · {fmtTime(m.start)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="m-0 text-[15px] text-muted">لا لقاءات في الجدول بعد. المواعيد تُسحب من الجدول تلقائياً.</p>,
      undefined, "تُسحب من الجدول تلقائياً",
    );
  }
  // contact
  const s = c.org.socials ?? {};
  return shell(
    <>
      <div className="flex flex-col">
        {[["الجوال", c.org.contact_phone], ["واتساب", c.org.whatsapp], ["إكس", s.x], ["إنستغرام", s.instagram], ["سناب شات", s.snapchat], ["تيك توك", s.tiktok], ["المتجر", c.org.store_url]]
          .filter(([, v]) => v).map(([l, v]) => (
            <div key={l} className="flex justify-between gap-3 py-2 border-t border-line first:border-t-0 text-[15px]">
              <span className="text-muted">{l}</span><span dir="ltr" className="break-all">{v}</span>
            </div>
          ))}
      </div>
      {!c.org.contact_phone && <p className="m-0 text-[14px] text-warning">رقم التواصل غير مدخل. يُدخل من بيانات المؤسسة في الإعدادات.</p>}
      {c.orgEditable && <ButtonLink variant="ghost" href="/settings/org" className="self-start"><Icon name="settings" size={16} />بيانات المؤسسة</ButtonLink>}
    </>,
    undefined, "ثابتة لكل المشاريع، من الإعدادات",
  );
}

type Shell = (children: React.ReactNode, onSave?: () => void, sub?: string) => React.ReactNode;

function NameDlg({ c, shell }: { c: DlgCtx; shell: Shell }) {
  const [t, setT] = useState(c.file.tagline ?? "");
  return <>{shell(
    <>
      <Field label="اسم المشروع" hint="من البطاقة المعتمدة"><Input value={c.facts.name} disabled /></Field>
      <Field label="العبارة التسويقية" hint="سطر قصير يشد ولي الأمر. حتى 120 حرفاً.">
        <Input value={t} onChange={(e) => setT(e.target.value)} maxLength={120} placeholder="مثال: صيف يصنع القادة" disabled={!c.editable} />
      </Field>
    </>,
    () => c.save("name", { tagline: t }),
  )}</>;
}

function LinesDlg({ c, shell, k, initial, hint, placeholder }: { c: DlgCtx; shell: Shell; k: "goals"; initial: string[]; hint: string; placeholder: string }) {
  const [rows, setRows] = useState<string[]>(initial.length ? initial : [""]);
  return <>{shell(
    <>
      <p className="m-0 text-[14px] text-muted">{hint}</p>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2 items-start">
          <Textarea value={r} onChange={(e) => setRows(rows.map((x, j) => (j === i ? e.target.value : x)))} maxLength={300} placeholder={placeholder} aria-label={`الهدف ${i + 1}`} className="min-h-[60px]" />
          <button type="button" aria-label="حذف" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="w-10 h-10 rounded-[10px] inline-flex items-center justify-center text-muted hover:bg-soft cursor-pointer flex-none">
            <Icon name="trash" size={18} />
          </button>
        </div>
      ))}
      {rows.length < 12 && <Button variant="ghost" className="self-start" onClick={() => setRows([...rows, ""])}><Icon name="plus" size={16} />هدف آخر</Button>}
    </>,
    () => c.save(k, rows.map((r) => r.trim()).filter(Boolean)),
    "من البطاقة، بصياغة ولي الأمر",
  )}</>;
}

function ActsDlg({ c, shell }: { c: DlgCtx; shell: Shell }) {
  const [sel, setSel] = useState<string[]>(c.file.activities);
  const [add, setAdd] = useState("");
  const all = [...new Set([...c.segTitles, ...c.file.activities, ...sel])];
  const toggle = (t: string) => setSel(sel.includes(t) ? sel.filter((x) => x !== t) : [...sel, t]);
  return <>{shell(
    <>
      <p className="m-0 text-[14px] text-muted">اختر ما يهم ولي الأمر من فقرات الجدول، أو أضف فقرة.</p>
      {all.length ? (
        <div className="flex flex-wrap gap-2">{all.map((t) => <Pill key={t} on={sel.includes(t)} onClick={() => toggle(t)}>{t}</Pill>)}</div>
      ) : <p className="m-0 text-[14px] text-muted">لا فقرات في الجدول بعد.</p>}
      <div className="flex gap-2">
        <Input value={add} onChange={(e) => setAdd(e.target.value)} maxLength={120} placeholder="فقرة أخرى" aria-label="فقرة أخرى" />
        <Button variant="ghost" disabled={add.trim().length < 2 || sel.length >= 12} onClick={() => { setSel([...sel, add.trim()]); setAdd(""); }}>إضافة</Button>
      </div>
    </>,
    () => c.save("acts", sel),
    `من الجدول · ${sel.length} مختارة`,
  )}</>;
}

function GuestsDlg({ c, shell }: { c: DlgCtx; shell: Shell }) {
  const [has, setHas] = useState<boolean | null>(c.file.has_guests);
  const [list, setList] = useState<Guest[]>(c.file.guests);
  const set = (i: number, v: Partial<Guest>) => setList(list.map((g, j) => (j === i ? { ...g, ...v } : g)));
  return <>{shell(
    <>
      <Group label="هل في المشروع ضيوف؟">
        <div className="flex gap-2"><Pill on={has === true} onClick={() => setHas(true)}>يوجد ضيوف</Pill><Pill on={has === false} onClick={() => setHas(false)}>لا يوجد</Pill></div>
      </Group>
      {has && (
        <>
          {list.map((g, i) => (
            <ListBox key={i} onRemove={() => setList(list.filter((_, j) => j !== i))}>
              <Field label="الاسم"><Input value={g.name ?? ""} onChange={(e) => set(i, { name: e.target.value })} maxLength={120} /></Field>
              <Field label="نبذة"><Textarea value={g.bio ?? ""} onChange={(e) => set(i, { bio: e.target.value })} maxLength={300} placeholder="مثال: مدرب في مهارات القيادة" /></Field>
              <PhotoPick path={g.photo} c={c} onChange={(ph) => set(i, { photo: ph })} />
            </ListBox>
          ))}
          {list.length < 12 && <Button variant="ghost" className="self-start" onClick={() => setList([...list, { name: "", bio: "", photo: null }])}><Icon name="plus" size={16} />ضيف</Button>}
          <p className="m-0 text-[13px] text-muted">كل ضيف يحتاج اسماً ونبذة وصورة.</p>
        </>
      )}
    </>,
    has === null ? undefined : () => c.save("guests", { has, list }),
  )}</>;
}

function VisitsDlg({ c, shell }: { c: DlgCtx; shell: Shell }) {
  const [list, setList] = useState<Visit[]>(c.file.visits);
  const set = (i: number, v: Partial<Visit>) => setList(list.map((g, j) => (j === i ? { ...g, ...v } : g)));
  return <>{shell(
    <>
      {list.length === 0 && <p className="m-0 text-[14px] text-muted">لا زيارات. أضف زيارة إن كان في البرنامج زيارة لمكان.</p>}
      {list.map((g, i) => (
        <ListBox key={i} onRemove={() => setList(list.filter((_, j) => j !== i))}>
          <Field label="المكان"><Input value={g.name ?? ""} onChange={(e) => set(i, { name: e.target.value })} maxLength={120} /></Field>
          <Field label="نبذة (اختياري)"><Textarea value={g.note ?? ""} onChange={(e) => set(i, { note: e.target.value })} maxLength={300} /></Field>
          <PhotoPick path={g.photo} c={c} onChange={(ph) => set(i, { photo: ph })} />
        </ListBox>
      ))}
      {list.length < 12 && <Button variant="ghost" className="self-start" onClick={() => setList([...list, { name: "", note: "", photo: null }])}><Icon name="plus" size={16} />زيارة</Button>}
    </>,
    () => c.save("visits", list),
  )}</>;
}

function DestDlg({ c, shell }: { c: DlgCtx; shell: Shell }) {
  const d = c.file.destination;
  const [city, setCity] = useState(d?.city ?? "");
  const [note, setNote] = useState(d?.note ?? "");
  const [photo, setPhoto] = useState<string | null>(d?.photo ?? null);
  return <>{shell(
    <>
      <Field label="المدينة أو المكان"><Input value={city} onChange={(e) => setCity(e.target.value)} maxLength={120} /></Field>
      <Field label="نبذة عن الوجهة"><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
      <PhotoPick path={photo} c={c} onChange={setPhoto} label="صورة" />
    </>,
    () => c.save("dest", { city, note, photo }),
    "للرحلات",
  )}</>;
}

function TeamDlg({ c, shell }: { c: DlgCtx; shell: Shell }) {
  const base: Crew[] = c.required.map((id) => c.file.team.find((t) => t.user_id === id) ?? { user_id: id, role: c.people.find((x) => x.id === id)?.role ?? null, bio: "", photo: null });
  const [list, setList] = useState<Crew[]>([...base, ...c.file.team.filter((t) => !c.required.includes(t.user_id))]);
  const set = (i: number, v: Partial<Crew>) => setList(list.map((g, j) => (j === i ? { ...g, ...v } : g)));
  const name = (id: string) => c.people.find((x) => x.id === id)?.name ?? "عضو الفريق";
  const others = c.people.filter((x) => !list.some((t) => t.user_id === x.id));
  return <>{shell(
    <>
      {list.map((t, i) => (
        <div key={t.user_id} className="rounded-[12px] border border-line p-3 flex flex-col gap-2.5">
          <span className="text-[15px] font-semibold">{name(t.user_id)}</span>
          <Field label="الصفة"><Input value={t.role ?? ""} onChange={(e) => set(i, { role: e.target.value })} maxLength={80} /></Field>
          <Field label="نبذة"><Textarea value={t.bio ?? ""} onChange={(e) => set(i, { bio: e.target.value })} maxLength={300} placeholder="سطران عن خبرته مع الطلاب" /></Field>
          <PhotoPick path={t.photo} c={c} onChange={(ph) => set(i, { photo: ph })} />
          {!c.required.includes(t.user_id) && <Button variant="link" className="self-start" onClick={() => setList(list.filter((_, j) => j !== i))}><Icon name="trash" size={16} />إزالة من الطاقم</Button>}
        </div>
      ))}
      {others.length > 0 && list.length < 12 && (
        <Group label="أضف من فريق المشروع (اختياري)">
          <div className="flex flex-wrap gap-2">
            {others.map((x) => <Pill key={x.id} on={false} onClick={() => setList([...list, { user_id: x.id, role: x.role, bio: "", photo: null }])}>{x.name}</Pill>)}
          </div>
        </Group>
      )}
    </>,
    () => c.save("team", list),
    "قائد المشروع وقائد المرحلة: صورة ونبذة لكل منهما",
  )}</>;
}

function RegDlg({ c, shell }: { c: DlgCtx; shell: Shell }) {
  const f = c.file;
  const [v, setV] = useState({
    price: f.price != null ? String(Number(f.price)) : "", old_price: f.old_price != null ? String(Number(f.old_price)) : "",
    discount_until: f.discount_until ?? "", reg_from: f.reg_from ?? "", reg_to: f.reg_to ?? "",
    seats: f.seats != null ? String(f.seats) : "", store_url: f.store_url ?? "",
  });
  const [disc, setDisc] = useState(f.old_price != null);
  const up = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  return <>{shell(
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="السعر (ر.س)"><Input inputMode="decimal" value={v.price} onChange={up("price")} placeholder="450" /></Field>
        <Field label="عدد المقاعد" hint={c.facts.target ? `فارغ = المستهدف (${c.facts.target})` : undefined}>
          <Input inputMode="numeric" value={v.seats} onChange={up("seats")} placeholder={c.facts.target ? String(c.facts.target) : ""} />
        </Field>
      </div>
      <Group label="هل يوجد خصم؟">
        <div className="flex gap-2"><Pill on={!disc} onClick={() => setDisc(false)}>لا</Pill><Pill on={disc} onClick={() => setDisc(true)}>نعم</Pill></div>
      </Group>
      {disc && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="السعر قبل الخصم"><Input inputMode="decimal" value={v.old_price} onChange={up("old_price")} placeholder="550" /></Field>
          <Field label="ينتهي الخصم في"><Input type="date" value={v.discount_until} onChange={up("discount_until")} /></Field>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="يبدأ التسجيل"><Input type="date" value={v.reg_from} onChange={up("reg_from")} /></Field>
        <Field label="ينتهي التسجيل"><Input type="date" value={v.reg_to} onChange={up("reg_to")} /></Field>
      </div>
      <Field label="رابط المشروع في المتجر (اختياري)" hint="منه يُصنع رمز QR. حين يُربط متجر زد يُملأ تلقائياً.">
        <Input dir="ltr" inputMode="url" value={v.store_url} onChange={up("store_url")} placeholder="https://" />
      </Field>
    </>,
    () => {
      const num = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim();
      c.save("reg", {
        ...v, price: num(v.price), seats: num(v.seats), old_price: disc ? num(v.old_price) : "", discount_until: disc ? v.discount_until : "",
      });
    },
    "يدوي حتى ربط المتجر",
  )}</>;
}

function ExtrasDlg({ c, shell }: { c: DlgCtx; shell: Shell }) {
  const [list, setList] = useState<Extra[]>(c.file.extras);
  const [t, setT] = useState("");
  const [kind, setKind] = useState(EXTRA_KINDS[0]);
  return <>{shell(
    <>
      {list.length > 0 && (
        <ul className="m-0 p-0 list-none flex flex-col">
          {list.map((x, i) => (
            <li key={i} className="flex items-center gap-3 py-2 border-t border-line first:border-t-0">
              <span className="flex-1 min-w-0 flex flex-col"><span className="text-[15px] break-words">{x.title}</span><span className="text-[13px] text-muted">{x.kind}</span></span>
              <button type="button" aria-label="حذف" onClick={() => setList(list.filter((_, j) => j !== i))} className="w-10 h-10 rounded-[10px] inline-flex items-center justify-center text-muted hover:bg-soft cursor-pointer flex-none">
                <Icon name="trash" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Group label="نوع الإضافة">
        <div className="flex flex-wrap gap-2">{EXTRA_KINDS.map((k) => <Pill key={k} on={kind === k} onClick={() => setKind(k)}>{k}</Pill>)}</div>
      </Group>
      <div className="flex gap-2">
        <Input value={t} onChange={(e) => setT(e.target.value)} maxLength={200} placeholder="مثال: جوائز أسبوعية للمتميزين" aria-label="الإضافة" />
        <Button variant="ghost" disabled={t.trim().length < 2 || list.length >= 12} onClick={() => { setList([...list, { title: t.trim(), kind }]); setT(""); }}>إضافة</Button>
      </div>
    </>,
    () => c.save("extras", list),
    "أي شيء يميز المشروع",
  )}</>;
}

function OutputDialog({ file, ready, pending, error, onClose, onGo }: {
  file: MarketingFile; ready: boolean; pending: boolean; error: string | null; onClose: () => void; onGo: (m: Output) => void;
}) {
  const [mode, setMode] = useState<Output>(file.output ?? "auto");
  const o = OUTPUTS.find((x) => x.key === mode)!;
  return (
    <Modal open onClose={onClose} title="إخراج الملف" subtitle="الملف التسويقي" icon="export"
      footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button onClick={() => onGo(mode)} disabled={!ready || pending}>{pending ? "جارٍ التنفيذ…" : mode === "auto" ? "فتح التصميم" : mode === "designer" ? "إرسال لماي اي" : "فتح التصميم والإرسال"}</Button></>}>
      <FormError error={error} />
      {!ready && <p className="m-0 text-[14px] text-warning">أكمل العناصر المطلوبة أولاً، ثم أخرج الملف.</p>}
      <div className="flex flex-col gap-2">
        {OUTPUTS.map((x) => (
          <button key={x.key} type="button" aria-pressed={mode === x.key} onClick={() => setMode(x.key)}
            className={`flex items-center gap-3 min-h-14 px-3 rounded-[12px] border text-start cursor-pointer ${mode === x.key ? "bg-blue-tint border-blue" : "bg-surface border-line-strong"}`}>
            <Icon name={mode === x.key ? "check" : x.icon} size={20} className="text-blue" />
            <span className="text-[15px] font-semibold text-navy">{x.label}</span>
          </button>
        ))}
      </div>
      <p className="m-0 text-[14px] text-muted">{o.hint}</p>
      {mode !== "designer" && <p className="m-0 text-[13px] text-muted">التصميم التلقائي يفتح صفحة جاهزة للطباعة: اختر «حفظ بصيغة PDF» من نافذة الطباعة.</p>}
      {file.design_request_id && mode !== "auto" && <p className="m-0 text-[13px] text-muted">سبق إرسال الطلب. الإرسال مرة أخرى يحدّث بياناته عند ماي اي.</p>}
    </Modal>
  );
}
