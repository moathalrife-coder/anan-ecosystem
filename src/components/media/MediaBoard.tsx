"use client";

import { stageLarge } from "@/lib/stage";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Modal } from "@/components/ui/Modal";
import { Section, Surface } from "@/components/ui/Section";
import { Field, FormError, Input, Select } from "@/components/settings/form";
import { formatDate } from "@/lib/format";
import {
  KIND_ICON, MEDIA_KINDS, M_STATE, byKind, cells, isImage, isVideo, summary,
  type Cell, type MMeeting, type MReq, type MediaKind,
} from "@/lib/media";
import type { MediaItem } from "@/lib/data/media";
import { addMedia, removeMedia, setFeatured, uploadMediaFile, type UploadedFile } from "@/app/(app)/projects/[id]/media/actions";

type Props = {
  projectId: string;
  meetings: MMeeting[];
  reqs: MReq[];
  items: MediaItem[];
  coverageStatus: string | null;
  canUpload: boolean;
  canManage: boolean;
  userId: string;
  today: string;
};

const ALL = "__all";
const NONE = "__none";

export function MediaBoard(p: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [fm, setFm] = useState<string>(ALL);
  const [fk, setFk] = useState<MediaKind | null>(null);
  const [best, setBest] = useState(false);
  const [view, setView] = useState<string | null>(null);
  const [limit, setLimit] = useState(24);

  const cs = useMemo(() => cells(p.reqs, p.meetings, p.items, p.today), [p.reqs, p.meetings, p.items, p.today]);
  const s = summary(cs);
  const kinds = byKind(cs);
  const featured = p.items.filter((i) => i.featured).length;
  const label = (id: string | null) => {
    const m = p.meetings.find((x) => x.id === id);
    return m ? `اللقاء ${m.n}` : "المشروع كاملاً";
  };

  const shown = p.items.filter((i) =>
    (fm === ALL || (fm === NONE ? !i.meeting_id : i.meeting_id === fm)) && (!fk || i.kind === fk) && (!best || i.featured));
  const current = p.items.find((i) => i.id === view) ?? null;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });

  // جدول اللقاءات: لكل لقاء خاناته حسب النوع
  const rows = p.meetings.map((m) => {
    const mine = cs.filter((c) => c.meeting?.id === m.id);
    const per = MEDIA_KINDS.map((k) => {
      const x = mine.filter((c) => c.req.kind === k);
      return { k, need: x.reduce((n, c) => n + c.need, 0), have: x.reduce((n, c) => n + c.have, 0) };
    }).filter((x) => x.need > 0);
    const late = mine.some((c) => c.due && c.have < c.need);
    return { m, per, late, uploaded: p.items.filter((i) => i.meeting_id === m.id).length };
  });
  const whole = cs.filter((c) => !c.meeting);

  const kpis: [string, string, string][] = [
    ["المطلوب", String(s.req), s.req ? "من متطلبات قائد المشروع" : "لا متطلبات معتمدة"],
    ["المرفوع", String(s.done), `${p.items.length} ملفاً في المعرض`],
    ["الإنجاز", `${s.pct}%`, M_STATE[s.state].label],
    ["مختارة للنشر", String(featured), featured ? "جاهزة للنشر" : "لم يُختر شيء بعد"],
  ];

  return (
    <>
      <Section
        order={0}
        title="الإعلامية"
        lead="مواد كل لقاء مقابل متطلبات قائد المشروع. كل رفع يصل إشعاره لمدير المشاريع وقائد المرحلة وقائد المشروع."
        action={p.canUpload ? <Button onClick={() => setUploading(true)}><Icon name="upload" size={16} />رفع مواد</Button> : undefined}
      >
        {!uploading && !current && <FormError error={error} />}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {kpis.map(([l, v, sub], i) => (
            <div key={l} className="rounded-[12px] p-3 bg-surface shadow-[var(--shadow-card)] flex flex-col gap-0.5 min-w-0">
              <span className="text-[13px] text-muted">{l}</span>
              <span className={`font-display font-semibold text-[20px] ${i === 2 && s.state === "late" ? "text-danger" : ""}`}>{v}</span>
              <span className="text-[13px] text-muted">{sub}</span>
            </div>
          ))}
        </div>

        {p.coverageStatus !== "approved" && (
          <Surface className="py-4 flex flex-wrap items-center gap-3">
            <Icon name="info" size={22} className="text-blue flex-none" />
            <span className="flex-1 min-w-[220px] text-[15px]">
              {p.coverageStatus ? "متطلبات الإعلام لم تُعتمد بعد." : "لم تُحدد متطلبات الإعلام بعد."} يحددها قائد المشروع في خطة اللجنة الإعلامية، وبعد اعتمادها يظهر هنا المطلوب لكل لقاء.
            </span>
            <Link href={`/projects/${p.projectId}/committees/media`} className="font-semibold text-[14px]">خطة الإعلامية</Link>
          </Surface>
        )}

        {s.req > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-4 items-start">
            <Surface className="py-3">
              <h3 className="m-0 mb-1 font-display text-[16px] font-semibold flex items-center gap-2 min-h-10">
                <Icon name="calendar" size={20} className="text-blue" />لكل لقاء
              </h3>
              <ul className="m-0 p-0 list-none flex flex-col">
                {rows.filter((r) => r.per.length || r.uploaded).map(({ m, per, late, uploaded }) => (
                  <li key={m.id} className="border-t border-line first:border-t-0">
                    <button type="button" onClick={() => { setFm(m.id); setFk(null); setBest(false); document.getElementById("media-gallery")?.scrollIntoView({ behavior: "smooth" }); }}
                      className="w-full min-h-14 py-2 px-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-start bg-transparent cursor-pointer text-navy rounded-[10px] hover:bg-soft">
                      <span className="min-w-[110px] flex flex-col">
                        <span className="text-[15px] font-semibold">اللقاء {m.n}</span>
                        <span className="text-[13px] text-muted">{formatDate(m.meeting_date)}</span>
                      </span>
                      <span className="flex-1 min-w-[180px] flex flex-wrap gap-1.5">
                        {per.length === 0 && <span className="text-[13px] text-muted">{uploaded} ملفاً بلا متطلبات</span>}
                        {per.map((x) => (
                          <span key={x.k} className={`inline-flex items-center gap-1 min-h-7 px-2 rounded-full text-[13px] ${x.have >= x.need ? "bg-success-bg text-success" : x.have ? "bg-warning-bg text-[#8f5a00]" : "bg-page text-muted"}`}>
                            <Icon name={KIND_ICON[x.k]} size={14} />{x.k} {x.have}/{x.need}
                          </span>
                        ))}
                      </span>
                      {late && <Badge tone="danger">متأخر</Badge>}
                    </button>
                  </li>
                ))}
                {whole.length > 0 && (
                  <li className="border-t border-line first:border-t-0 py-2 px-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span className="min-w-[110px] text-[15px] font-semibold">المشروع كاملاً</span>
                    <span className="flex-1 min-w-[180px] flex flex-wrap gap-1.5">
                      {whole.map((c) => (
                        <span key={c.req.id} className={`inline-flex items-center gap-1 min-h-7 px-2 rounded-full text-[13px] ${c.have >= c.need ? "bg-success-bg text-success" : "bg-page text-muted"}`}>
                          <Icon name={KIND_ICON[c.req.kind]} size={14} />{c.req.title} {c.have}/{c.need}
                        </span>
                      ))}
                    </span>
                  </li>
                )}
              </ul>
            </Surface>
            <Surface className="py-3 flex flex-col gap-3">
              <h3 className="m-0 font-display text-[16px] font-semibold flex items-center gap-2 min-h-10">
                <Icon name="chart" size={20} className="text-blue" />حسب نوع المادة
              </h3>
              {kinds.map((k) => (
                <div key={k.kind} className="flex flex-col gap-1">
                  <span className="flex items-center justify-between gap-2 text-[14px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name={KIND_ICON[k.kind]} size={16} className="text-muted" />{k.kind}</span>
                    <span className="text-muted text-[13px]">{k.done} من {k.req}</span>
                  </span>
                  <span className="h-2 rounded-full bg-page overflow-hidden" aria-hidden>
                    <span className="block h-full rounded-full" style={{ width: `${k.pct}%`, background: k.pct >= 100 ? "var(--color-success)" : "var(--color-blue)" }} />
                  </span>
                </div>
              ))}
            </Surface>
          </div>
        )}
      </Section>

      <Section order={1} id="media-gallery" title="المواد" lead={p.items.length ? undefined : "لا مواد مرفوعة بعد."}>
        {p.items.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Select aria-label="اللقاء" value={fm} onChange={(e) => setFm(e.target.value)} className="!w-auto min-w-[160px]">
                <option value={ALL}>كل اللقاءات</option>
                {p.meetings.map((m) => <option key={m.id} value={m.id}>اللقاء {m.n} · {formatDate(m.meeting_date)}</option>)}
                <option value={NONE}>بلا لقاء</option>
              </Select>
              <div className="flex gap-2 overflow-x-auto [&>button]:flex-none [&>button]:whitespace-nowrap max-w-full">
                <Pill on={!fk} onClick={() => setFk(null)}>كل الأنواع</Pill>
                {MEDIA_KINDS.filter((k) => p.items.some((i) => i.kind === k)).map((k) => (
                  <Pill key={k} on={fk === k} onClick={() => setFk(fk === k ? null : k)}>{k}</Pill>
                ))}
                <Pill on={best} onClick={() => setBest(!best)}>مختارة للنشر</Pill>
              </div>
            </div>
            {shown.length === 0 ? (
              <Surface className="py-6 text-center text-[15px] text-muted">لا مواد بهذا الفلتر.</Surface>
            ) : (
              <ul className="m-0 p-0 list-none grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {shown.slice(0, limit).map((i) => (
                  <li key={i.id} className="min-w-0">
                    <button type="button" onClick={() => setView(i.id)}
                      className="w-full text-start bg-surface rounded-[14px] overflow-hidden shadow-[var(--shadow-card)] cursor-pointer p-0 border-0 font-[inherit] text-navy hover:-translate-y-px transition-transform">
                      <span className="relative block aspect-square bg-page">
                        {isImage(i.mime, i.file_name) && i.url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={i.url} alt={i.caption ?? i.file_name} loading="lazy" className="w-full h-full object-cover" />
                        ) : (
                          <span className="w-full h-full flex items-center justify-center text-muted">
                            <Icon name={isVideo(i.mime, i.file_name) ? "video" : "pdf"} size={36} />
                          </span>
                        )}
                        {i.featured && (
                          <span className="absolute top-2 start-2 inline-flex items-center gap-1 min-h-7 px-2 rounded-full text-[12px] font-semibold bg-orange text-on-accent">
                            <Icon name="star" size={14} />للنشر
                          </span>
                        )}
                      </span>
                      <span className="block px-3 py-2">
                        <span className="block text-[14px] font-semibold truncate">{i.caption ?? i.file_name}</span>
                        <span className="block text-[13px] text-muted truncate">{i.kind} · {label(i.meeting_id)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {shown.length > limit && (
              <Button variant="ghost" className="self-center" onClick={() => setLimit(limit + 48)}>عرض المزيد ({shown.length - limit})</Button>
            )}
          </>
        )}
      </Section>

      {uploading && (
        <UploadDialog
          {...p}
          cs={cs}
          onClose={() => setUploading(false)}
          onDone={() => { setUploading(false); router.refresh(); }}
        />
      )}

      {current && (
        <Modal open size="lg" onClose={() => { setView(null); setError(null); }} title={current.caption ?? current.file_name}
          subtitle={`${current.kind} · ${label(current.meeting_id)}`} icon={KIND_ICON[current.kind as MediaKind] ?? "image"}
          footer={
            <>
              {(p.canManage || current.uploaded_by === p.userId) && (
                <RemoveButton pending={pending} onRemove={() => run(() => removeMedia(p.projectId, current.id), () => setView(null))} />
              )}
              {p.canUpload && (
                <Button variant="ghost" disabled={pending} onClick={() => run(() => setFeatured(p.projectId, current.id, !current.featured))}>
                  <Icon name="star" size={18} />{current.featured ? "إلغاء الاختيار للنشر" : "اختيار للنشر"}
                </Button>
              )}
              {current.url && (
                <a href={current.url} download={current.file_name} target="_blank" rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-[12px] font-semibold text-[14px] min-h-10 px-4 bg-blue text-white hover:text-white no-underline">
                  <Icon name="export" size={18} />تنزيل
                </a>
              )}
            </>
          }>
          <FormError error={error} />
          <div className="rounded-[12px] overflow-hidden bg-page flex items-center justify-center min-h-[200px]">
            {isImage(current.mime, current.file_name) && current.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={current.url} alt={current.caption ?? current.file_name} className="max-w-full max-h-[60vh] object-contain" />
            ) : isVideo(current.mime, current.file_name) && current.url ? (
              <video src={current.url} controls className="max-w-full max-h-[60vh]" />
            ) : (
              <span className="py-10 text-muted flex flex-col items-center gap-2"><Icon name="pdf" size={40} />{current.file_name}</span>
            )}
          </div>
          <dl className="m-0 grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[14.5px]">
            <dt className="text-muted">رفعها</dt><dd className="m-0">{current.by ?? "—"} · {formatDate(current.created_at)}</dd>
            <dt className="text-muted">المتطلب</dt><dd className="m-0">{p.reqs.find((r) => r.id === current.requirement_id)?.title ?? "مادة إضافية"}</dd>
            <dt className="text-muted">الملف</dt><dd className="m-0 break-all">{current.file_name}</dd>
          </dl>
        </Modal>
      )}
    </>
  );
}

function RemoveButton({ pending, onRemove }: { pending: boolean; onRemove: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <Button variant="ghost" disabled={pending} className="me-auto text-danger" onClick={() => (sure ? onRemove() : setSure(true))}>
      <Icon name="trash" size={18} />{sure ? "تأكيد الحذف" : "حذف"}
    </Button>
  );
}

/* ---------------------------------------------------------------- الرفع */

function UploadDialog({ projectId, meetings, reqs, cs, today, onClose, onDone }: Props & { cs: Cell[]; onClose: () => void; onDone: () => void }) {
  const past = meetings.filter((m) => m.meeting_date <= today);
  const [meeting, setMeeting] = useState<string>(meetings.find((m) => m.meeting_date === today)?.id ?? past.at(-1)?.id ?? meetings[0]?.id ?? "");
  const opts = reqs.filter((r) => (r.perMeeting ? !r.meeting_id || r.meeting_id === meeting : true));
  const [req, setReq] = useState<string | null>(opts[0]?.id ?? null);
  const [kind, setKind] = useState<MediaKind>("صور");
  const [caption, setCaption] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const chosen = opts.find((r) => r.id === req) ?? null;
  const cellOf = (r: MReq) => cs.find((c) => c.req.id === r.id && (r.perMeeting ? c.meeting?.id === meeting : !c.meeting));

  const send = async () => {
    setError(null);
    if (!files.length) return setError("اختر الملفات");
    if (files.length > 50) return setError("حتى 50 ملفاً في الدفعة الواحدة");
    const done: UploadedFile[] = [];
    for (let k = 0; k < files.length; k++) {
      setBusy(`جارٍ رفع ${k + 1} من ${files.length}…`);
      const fd = new FormData();
      fd.set("project", projectId);
      fd.set("file", files[k]);
      const staged = await stageLarge(fd, `projects/${projectId}/media`);
      if (staged) { setBusy(null); return setError(staged); }
      const r = await uploadMediaFile(fd).catch(() => ({ ok: false as const, error: "انقطع الاتصال أثناء الرفع" }));
      if (!r.ok) { setBusy(null); return setError(r.error); }
      done.push(r.data!);
    }
    setBusy("جارٍ الحفظ…");
    const r = await addMedia(projectId, {
      meeting: chosen && !chosen.perMeeting ? null : meeting || null,
      kind: chosen?.kind ?? kind,
      requirement: chosen?.id ?? null,
      caption,
      files: done,
    });
    setBusy(null);
    if (!r.ok) return setError(r.error);
    onDone();
  };

  return (
    <Modal open onClose={busy ? () => {} : onClose} title="رفع مواد" subtitle="يصل إشعار لمدير المشاريع وقائد المرحلة وقائد المشروع" icon="upload"
      footer={
        <>
          <Button variant="ghost" disabled={!!busy} onClick={onClose}>إلغاء</Button>
          <Button disabled={!!busy || !files.length} onClick={send}>{busy ?? (files.length ? `رفع ${files.length} ${files.length === 1 ? "ملف" : files.length === 2 ? "ملفين" : "ملفات"}` : "رفع")}</Button>
        </>
      }>
      <FormError error={error} />
      {meetings.length > 0 && (
        <Field label="اللقاء">
          <Select value={meeting} onChange={(e) => {
            const v = e.target.value;
            setMeeting(v);
            setReq(reqs.find((r) => (r.perMeeting ? !r.meeting_id || r.meeting_id === v : true))?.id ?? null);
          }}>
            {meetings.map((m) => <option key={m.id} value={m.id}>اللقاء {m.n} · {formatDate(m.meeting_date)}</option>)}
          </Select>
        </Field>
      )}
      <div role="group" aria-label="المادة" className="flex flex-col gap-1.5">
        <span className="text-[14px] font-semibold">المادة</span>
        <div className="flex flex-wrap gap-2">
          {opts.map((r) => {
            const c = cellOf(r);
            return (
              <Pill key={r.id} on={req === r.id} onClick={() => setReq(r.id)}>
                {r.title}{c ? ` · ${c.have}/${c.need}` : ""}{r.perMeeting ? "" : " · للمشروع"}
              </Pill>
            );
          })}
          <Pill on={req === null} onClick={() => setReq(null)}>مادة إضافية</Pill>
        </div>
        {opts.length === 0 && <span className="text-[13px] text-muted">لا متطلبات معتمدة لهذا اللقاء، فتُرفع كمادة إضافية.</span>}
      </div>
      {req === null && (
        <div role="group" aria-label="النوع" className="flex flex-col gap-1.5">
          <span className="text-[14px] font-semibold">النوع</span>
          <div className="flex flex-wrap gap-2">
            {MEDIA_KINDS.map((k) => <Pill key={k} on={kind === k} onClick={() => setKind(k)}>{k}</Pill>)}
          </div>
        </div>
      )}
      <Field label="وصف (اختياري)">
        <Input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={300} placeholder="مثال: افتتاح اللقاء" />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-[14px] font-semibold">الملفات</span>
        <label className={`flex items-center gap-3 min-h-12 px-3 rounded-[12px] border border-dashed border-line-strong bg-page cursor-pointer ${busy ? "opacity-50 pointer-events-none" : ""}`}>
          <input type="file" multiple accept="image/*,video/*,application/pdf" disabled={!!busy} className="sr-only"
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          <Icon name="upload" size={20} className="text-blue flex-none" />
          <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">
            {files.length ? (files.length === 1 ? files[0].name : `${files.length} ملفات مختارة`) : "اختر الملفات من جهازك"}
          </span>
        </label>
        <span className="text-[13px] text-muted">صور أو مقاطع أو PDF، حتى 50 ميغابايت للملف، و50 ملفاً في الدفعة.</span>
      </div>
    </Modal>
  );
}
