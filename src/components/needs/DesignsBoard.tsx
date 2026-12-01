"use client";

import { stageLarge } from "@/lib/stage";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Input, Select, Textarea } from "@/components/settings/form";
import { COMMITTEE_LABEL, type Committee } from "@/lib/team";
import { formatDate, formatDateTime } from "@/lib/format";
import { DESIGN_KINDS, MATERIALS, PRINTERS, designSteps, designTone, designWord, type Design } from "@/lib/needs";
import { addDesignNote, cancelDesign, requestDesign, setDesignStatus, uploadDesignFile } from "@/app/(app)/needs/actions";
import type { MeetingOpt } from "@/components/needs/NeedsBoard";

type Filter = "all" | "wait" | "ok" | "printed" | "cancelled";

/** طلبات التصميم: اللجنة تطلب وتعتمد، وماي اي تصمم وترفع النسخ وتطبع */
export function DesignsBoard({
  designs, meetings = [], projectId, committee, canRequest, canApprove, isVendor, showProject = false, openId,
}: {
  designs: Design[];
  meetings?: MeetingOpt[];
  projectId?: string;
  committee?: Committee;
  canRequest: boolean;
  /** اللجان التي يعتمد المستخدم نماذجها */
  canApprove: Committee[];
  isVendor: boolean;
  showProject?: boolean;
  openId?: string;
}) {
  const router = useRouter();
  const [f, setF] = useState<Filter>("all");
  const [openIdState, setOpenId] = useState<string | null>(openId && designs.some((d) => d.id === openId) ? openId : null);
  const [newDlg, setNewDlg] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });
  const live = designs.filter((d) => !d.cancelled);
  const filters: [Filter, string, number][] = [
    ["all", "الكل", live.length],
    ["wait", "بانتظار الاعتماد", live.filter((d) => d.status === 2).length],
    ["ok", "معتمد", live.filter((d) => d.status >= 3).length],
    ["printed", "طُبع", live.filter((d) => d.status === 5).length],
  ];
  if (designs.some((d) => d.cancelled)) filters.push(["cancelled", "ملغى", designs.filter((d) => d.cancelled).length]);
  const rows = designs.filter((d) => (f === "cancelled" ? d.cancelled : !d.cancelled && (f === "all" || (f === "wait" ? d.status === 2 : f === "ok" ? d.status >= 3 : d.status === 5))));
  const meetingLabel = (id: string | null) => meetings.find((m) => m.id === id)?.label ?? null;
  const open = designs.find((d) => d.id === openIdState) ?? null;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>
          <Icon name="image" size={22} className="text-blue" />
          {isVendor && !committee ? "طلبات التصميم" : "التصاميم"}
        </CardTitle>
        {canRequest && (
          <Button onClick={() => setNewDlg(true)}>
            <Icon name="plus" size={16} />
            طلب تصميم
          </Button>
        )}
      </div>
      <Caption>المسار: لم يبدأ، ثم قيد التصميم، ثم نموذج أولي تعتمده اللجنة، ثم نهائي معتمد، ثم قيد الطباعة، ثم طُبع. التصاميم الرقمية تنتهي عند «نهائي معتمد».</Caption>
      <FormError error={error} />
      <div className="flex gap-2 overflow-x-auto pb-1 [&>button]:flex-none [&>button]:whitespace-nowrap">
        {filters.map(([k, l, n]) => <Pill key={k} on={f === k} onClick={() => setF(k)}>{l} ({n})</Pill>)}
      </div>
      {rows.length === 0 ? (
        <div className="rounded-[12px] border border-dashed border-line-strong p-4 text-center text-[14px] text-muted">
          {designs.length ? "لا طلبات في هذا التصنيف." : "لا طلبات تصميم بعد."}
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((d) => {
            const meta = [
              showProject ? d.project_name : null,
              committee ? null : COMMITTEE_LABEL[d.committee],
              d.kind,
              meetingLabel(d.meeting_id) ?? (showProject ? null : "المشروع كاملاً"),
              d.printed ? "يُطبع" : "رقمي فقط",
              d.due_on ? `قبل ${formatDate(d.due_on)}` : null,
            ].filter(Boolean).join(" · ");
            return (
              <li key={d.id}>
                <button type="button" onClick={() => setOpenId(d.id)}
                  className="w-full text-start rounded-[12px] border border-line bg-surface hover:bg-page p-3 flex items-center gap-3 cursor-pointer">
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="font-semibold text-[15px]">{d.title}</span>
                    <span className="text-[13px] text-muted line-clamp-1">{meta}</span>
                  </span>
                  <Badge tone={designTone(d)}>{designWord(d)}</Badge>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {open && (
        <DesignDialog
          key={open.id + open.status + open.events.length}
          d={open}
          meetingLabel={meetingLabel(open.meeting_id)}
          isVendor={isVendor}
          canApprove={canApprove.includes(open.committee)}
          pending={pending}
          onClose={() => setOpenId(null)}
          onStatus={(s, note, close) => run(() => setDesignStatus(open.project_id, open.id, s, note), close ? () => setOpenId(null) : undefined)}
          onNote={(body, after) => run(() => addDesignNote(open.project_id, open.id, body), after)}
          onUpload={(fd) => run(async () => (await stageLarge(fd, `projects/${String(fd.get("project"))}/designs/${String(fd.get("req"))}`).then((e) => e && { ok: false, error: e })) || uploadDesignFile(fd))}
          onCancel={() => run(() => cancelDesign(open.project_id, open.id), () => setOpenId(null))}
        />
      )}
      {newDlg && projectId && committee && (
        <RequestDesignDialog
          meetings={meetings}
          pending={pending}
          onClose={() => setNewDlg(false)}
          onSend={(v) => run(() => requestDesign({ ...v, project: projectId, committee }), () => setNewDlg(false))}
        />
      )}
    </Card>
  );
}

function Stepper({ d }: { d: Design }) {
  const steps = designSteps(d.printed);
  return (
    <ol className="grid gap-1 m-0 p-0 list-none" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="مسار التصميم">
      {steps.map((s, i) => (
        <li key={s} className="flex flex-col gap-1 items-center text-center" aria-current={i === d.status ? "step" : undefined}>
          <span className={`h-1.5 w-full rounded-full ${d.cancelled ? "bg-surface-2" : i < d.status || (i === d.status && i === steps.length - 1) ? "bg-success" : i === d.status ? "bg-blue" : "bg-surface-2"}`} />
          <span className={`text-[11.5px] leading-4 ${i <= d.status ? "text-navy font-semibold" : "text-muted"}`}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

function DesignDialog({ d, meetingLabel, isVendor, canApprove, pending, onClose, onStatus, onNote, onUpload, onCancel }: {
  d: Design; meetingLabel: string | null; isVendor: boolean; canApprove: boolean; pending: boolean;
  onClose: () => void; onStatus: (s: number, note: string, close: boolean) => void; onNote: (b: string, after: () => void) => void;
  onUpload: (fd: FormData) => void; onCancel: () => void;
}) {
  const [note, setNote] = useState("");
  const [ret, setRet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const files = d.events.filter((e) => e.kind === "file");
  const log = d.events.filter((e) => e.kind !== "file");
  const live = !d.cancelled;
  const vendorNext: { s: number; label: string } | null = !live || !isVendor ? null
    : d.status === 0 ? { s: 1, label: "بدء التصميم" }
      : d.status === 1 && files.length ? { s: 2, label: "إرسال النموذج للاعتماد" }
        : d.printed && d.status === 3 ? { s: 4, label: "بدء الطباعة" }
          : d.printed && d.status === 4 ? { s: 5, label: "تمت الطباعة" } : null;
  const approve = live && canApprove && d.status === 2;
  const rows: [string, string | null][] = [
    ["المشروع", d.project_name || null],
    ["اللجنة", COMMITTEE_LABEL[d.committee]],
    ["النوع", d.kind],
    ["مرتبط بـ", meetingLabel ?? "المشروع كاملاً"],
    ["المقاس", d.size],
    ["مطلوب قبل", d.due_on ? formatDate(d.due_on) : null],
    ["بعد التصميم", d.printed ? "يُطبع" : "رقمي فقط"],
    ["عدد النسخ", d.printed && d.copies ? String(d.copies) : null],
    ["الخامة", d.printed ? d.material : null],
    ["جهة الطباعة", d.printed ? d.printer : null],
  ];
  return (
    <Modal open onClose={onClose} title={d.title} subtitle={`${designWord(d)} · ${d.kind}`} icon="image" size="lg"
      footer={
        <div className="flex flex-wrap justify-between gap-2 w-full">
          <span>
            {live && canApprove && d.status < 3 && (confirm ? (
              <Button className="bg-danger! hover:bg-danger!" disabled={pending} onClick={onCancel}>تأكيد إلغاء الطلب</Button>
            ) : (
              <Button variant="ghost" onClick={() => setConfirm(true)}>إلغاء الطلب</Button>
            ))}
          </span>
          <span className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={onClose}>إغلاق</Button>
            {approve && !ret && <Button variant="ghost" onClick={() => setRet(true)}>إعادة بملاحظات</Button>}
            {approve && ret && <Button disabled={pending || note.trim().length < 3} onClick={() => onStatus(1, note, true)}>إرسال ملاحظات التعديل</Button>}
            {approve && !ret && <Button disabled={pending} onClick={() => onStatus(3, "", true)}><Icon name="check" size={16} />اعتماد النسخة</Button>}
            {vendorNext && <Button disabled={pending} onClick={() => onStatus(vendorNext.s, "", false)}>{vendorNext.label}</Button>}
          </span>
        </div>
      }>
      <div className="flex flex-col gap-4">
        <Stepper d={d} />
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 m-0">
          {rows.filter(([, v]) => v).map(([l, v]) => (
            <div key={l} className="flex flex-col">
              <dt className="text-[13px] text-muted">{l}</dt>
              <dd className="m-0 text-[14.5px]">{v}</dd>
            </div>
          ))}
        </dl>
        {d.details && <div className="rounded-[12px] bg-page p-3 text-[14px] whitespace-pre-line"><b>التفاصيل والمحتوى:</b> {d.details}</div>}

        <div className="flex flex-col gap-2">
          <span className="font-semibold text-[14px]">النسخ المرفوعة ({files.length})</span>
          {files.length === 0 ? <Caption>لم تُرفع أي نسخة بعد.</Caption> : (
            <ul className="flex flex-col gap-1.5">
              {files.map((e, i) => (
                <li key={e.id} className="flex items-center gap-2 text-[14px]">
                  <Icon name={e.file_name?.toLowerCase().endsWith(".pdf") ? "pdf" : "image"} size={18} className="text-blue" />
                  {e.url ? <a href={e.url} target="_blank" rel="noreferrer" className="flex-1 truncate">النسخة {i + 1}: {e.file_name}</a> : <span className="flex-1 truncate">النسخة {i + 1}: {e.file_name}</span>}
                  <span className="text-[12px] text-muted">{formatDateTime(e.at)}</span>
                </li>
              ))}
            </ul>
          )}
          {isVendor && live && d.status <= 2 && (
            <form className="flex flex-wrap items-center gap-2" onSubmit={(ev) => ev.preventDefault()}>
              <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" aria-label="اختر نسخة"
                onChange={(ev) => {
                  const file = ev.target.files?.[0];
                  if (!file) return;
                  const fd = new FormData();
                  fd.set("project", d.project_id); fd.set("req", d.id); fd.set("file", file);
                  onUpload(fd);
                  ev.target.value = "";
                }} />
              <Button variant="ghost" disabled={pending} onClick={() => fileRef.current?.click()}>
                <Icon name="upload" size={16} />
                {pending ? "جارٍ الرفع…" : "رفع نسخة"}
              </Button>
              <Caption>صورة أو PDF حتى 25 ميغابايت.</Caption>
            </form>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <span className="font-semibold text-[14px]">ملاحظات التعديل والسجل</span>
          {log.length === 0 ? <Caption>لا ملاحظات بعد.</Caption> : (
            <ul className="flex flex-col">
              {log.map((e) => (
                <li key={e.id} className="border-t border-line first:border-t-0 py-2 flex flex-col gap-0.5 text-[14px]">
                  <span className="flex flex-wrap gap-2 items-center">
                    {e.kind === "status" && e.status !== null && <Badge tone="info">{designSteps(true)[e.status]}</Badge>}
                    <span className="font-semibold">{e.by?.full_name ?? (e.kind === "status" ? "" : "ماي اي")}</span>
                    <span className="text-[12px] text-muted">{formatDateTime(e.at)}</span>
                  </span>
                  {e.body && <span className="whitespace-pre-line">{e.body}</span>}
                </li>
              ))}
            </ul>
          )}
          {live && (isVendor || canApprove) && (
            <div className="flex flex-col gap-2">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000}
                placeholder={ret ? "ما الذي يحتاج تعديلاً في النسخة؟" : "ملاحظة للطرف الآخر"} aria-label="ملاحظة" />
              {!ret && (
                <span>
                  <Button variant="ghost" disabled={pending || note.trim().length < 2} onClick={() => onNote(note, () => setNote(""))}>
                    <Icon name="chat" size={16} />
                    إضافة ملاحظة
                  </Button>
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

type DesignValues = { title: string; kind: string; meeting: string | null; size: string; due: string | null; printed: boolean; copies: string; material: string; printer: string; details: string };

function RequestDesignDialog({ meetings, pending, onClose, onSend }: {
  meetings: MeetingOpt[]; pending: boolean; onClose: () => void; onSend: (v: DesignValues) => void;
}) {
  const [v, setV] = useState<DesignValues>({ title: "", kind: "", meeting: null, size: "", due: null, printed: true, copies: "", material: MATERIALS[0], printer: PRINTERS[0], details: "" });
  const up = (p: Partial<DesignValues>) => setV((x) => ({ ...x, ...p }));
  const ok = v.title.trim().length >= 2 && v.kind && (!v.printed || Number(v.copies) >= 1);
  return (
    <Modal open onClose={onClose} title="طلب تصميم جديد" subtitle="يصل لماي اي، وتتابع حالته هنا" icon="image" size="lg"
      footer={
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={!ok || pending} onClick={() => onSend(v)}>إرسال الطلب</Button>
        </div>
      }>
      <div className="flex flex-col gap-4">
        <Field label="نوع التصميم">
          <div className="flex flex-wrap gap-2">
            {DESIGN_KINDS.map((k) => <Pill key={k} on={v.kind === k} onClick={() => up({ kind: k })}>{k}</Pill>)}
          </div>
        </Field>
        <Field label="العنوان">
          <Input value={v.title} onChange={(e) => up({ title: e.target.value })} maxLength={150} placeholder="مثال: بوستر دورة مهارات القيادة" />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="مرتبط بـ">
            <Select value={v.meeting ?? ""} onChange={(e) => up({ meeting: e.target.value || null })}>
              <option value="">المشروع كاملاً</option>
              {meetings.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </Select>
          </Field>
          <Field label="مطلوب قبل">
            <Input type="date" value={v.due ?? ""} onChange={(e) => up({ due: e.target.value || null })} />
          </Field>
          <Field label="المقاس">
            <Input value={v.size} onChange={(e) => up({ size: e.target.value })} maxLength={60} placeholder="مثال: A3، أو 16:9 للشرائح" />
          </Field>
          <Field label="بعد التصميم">
            <div className="flex flex-wrap gap-2">
              <Pill on={v.printed} onClick={() => up({ printed: true })}>يُطبع</Pill>
              <Pill on={!v.printed} onClick={() => up({ printed: false })}>رقمي فقط</Pill>
            </div>
          </Field>
        </div>
        {v.printed && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="عدد النسخ">
              <Input type="number" inputMode="numeric" min={1} value={v.copies} onChange={(e) => up({ copies: e.target.value })} />
            </Field>
            <Field label="الخامة">
              <Select value={v.material} onChange={(e) => up({ material: e.target.value })}>
                {MATERIALS.map((m) => <option key={m}>{m}</option>)}
              </Select>
            </Field>
            <Field label="جهة الطباعة">
              <Select value={v.printer} onChange={(e) => up({ printer: e.target.value })}>
                {PRINTERS.map((m) => <option key={m}>{m}</option>)}
              </Select>
            </Field>
          </div>
        )}
        <Field label="التفاصيل والمحتوى">
          <Textarea value={v.details} onChange={(e) => up({ details: e.target.value })} maxLength={3000} placeholder="النصوص المطلوبة، والألوان، وأي مرجع" />
        </Field>
      </div>
    </Modal>
  );
}
