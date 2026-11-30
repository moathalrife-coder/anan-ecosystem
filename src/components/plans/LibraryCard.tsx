"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/settings/form";
import { formatDate } from "@/lib/format";
import { fieldText, type PlanData } from "@/lib/plans";
import { LIBS, RATING_TONE, avgRating, libAsPart, type LibEntry, type LibKind } from "@/lib/libraries";
import { PlanItemDialog } from "@/components/plans/PlanItemDialog";
import { ThankButton } from "@/components/thanks/ThankButton";

/** مكتبة مشتركة بين المشاريع: بحث، وإضافة، وتقييم، واستخدام في خطة هذا المشروع */
export function LibraryCard({
  kind, entries, projectId, userId, canWrite, canUse, pending, onSave, onArchive, onRate, onUse,
}: {
  kind: LibKind;
  entries: LibEntry[];
  projectId: string;
  userId: string;
  canWrite: boolean;
  canUse: boolean;
  pending: boolean;
  onSave: (entry: string | null, title: string, data: PlanData, after: () => void) => void;
  onArchive: (entry: string, after: () => void) => void;
  onRate: (entry: string, rating: string, note: string, after: () => void) => void;
  onUse: (e: LibEntry) => void;
}) {
  const def = LIBS[kind];
  const part = libAsPart(def);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<LibEntry | null>(null);
  const [edit, setEdit] = useState<LibEntry | "new" | null>(null);
  const shown = entries.filter((e) => {
    const t = q.trim();
    return !t || e.title.includes(t) || Object.values(e.data).some((v) => (Array.isArray(v) ? JSON.stringify(v) : v).includes(t));
  });
  const sub = (e: LibEntry) => def.fields.slice(0, 3).map((f) => fieldText(f, e.data[f.key])).filter(Boolean).join(" · ");

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>
          <Icon name="book" size={22} className="text-blue" />
          {def.label}
        </CardTitle>
        {canWrite && (
          <Button variant="ghost" onClick={() => setEdit("new")}>
            <Icon name="plus" size={16} />
            إضافة {def.itemLabel}
          </Button>
        )}
      </div>
      <Caption>{def.desc}</Caption>
      {entries.length > 4 && (
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو المدينة أو التخصص" aria-label={`ابحث في ${def.label}`} />
      )}
      {shown.length === 0 ? (
        <div className="rounded-[12px] border border-dashed border-line-strong p-4 text-center text-[14px] text-muted">
          {entries.length ? "لا نتائج." : "المكتبة فارغة. أول إضافة منك تبقى لكل المشاريع القادمة."}
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((e) => {
            const avg = avgRating(e.ratings);
            return (
              <li key={e.id}>
                <button type="button" onClick={() => setOpen(e)}
                  className="w-full text-start rounded-[12px] border border-line bg-surface hover:bg-page p-3 flex items-center gap-3 cursor-pointer">
                  <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <span className="font-semibold text-[15px]">{e.title}</span>
                    <span className="text-[13px] text-muted line-clamp-1">
                      {sub(e) || "بدون تفاصيل"}
                      {e.ratings.length ? ` · استُخدم في ${e.ratings.length === 1 ? "مشروع واحد" : `${e.ratings.length} مشاريع`}` : ""}
                    </span>
                    {e.creator && <span className="text-[13px] text-muted">صاحب الفكرة: {e.creator.full_name}</span>}
                  </span>
                  {avg ? <Badge tone={RATING_TONE[avg]}>{avg}</Badge> : <Badge tone="neutral">جديد</Badge>}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {open && (
        <EntryDialog
          kind={kind}
          entry={open}
          projectId={projectId}
          own={open.created_by === userId}
          canEdit={canWrite && open.created_by === userId}
          canRate={canWrite}
          canUse={canUse}
          pending={pending}
          onClose={() => setOpen(null)}
          onEdit={() => { setEdit(open); setOpen(null); }}
          onArchive={() => onArchive(open.id, () => setOpen(null))}
          onRate={(r, n) => onRate(open.id, r, n, () => setOpen(null))}
          onUse={() => { onUse(open); setOpen(null); }}
        />
      )}
      {edit && (
        <PlanItemDialog
          part={part}
          item={edit === "new" ? null : { id: edit.id, committee: def.target.committee, part: kind, meeting_id: null, title: edit.title, data: edit.data, sort: 0 }}
          meetings={[]}
          sources={{ goals: [], committees: [] }}
          editable
          pending={pending}
          onClose={() => setEdit(null)}
          onSave={(title, _m, data) => onSave(edit === "new" ? null : edit.id, title, data, () => setEdit(null))}
        />
      )}
    </Card>
  );
}

function EntryDialog({ kind, entry, projectId, own, canEdit, canRate, canUse, pending, onClose, onEdit, onArchive, onRate, onUse }: {
  kind: LibKind; entry: LibEntry; projectId: string; own: boolean; canEdit: boolean; canRate: boolean; canUse: boolean; pending: boolean;
  onClose: () => void; onEdit: () => void; onArchive: () => void; onRate: (r: string, n: string) => void; onUse: () => void;
}) {
  const def = LIBS[kind];
  const mine = entry.ratings.find((r) => r.project_id === projectId);
  const [rating, setRating] = useState(mine?.rating ?? "");
  const [note, setNote] = useState(mine?.note ?? "");
  const [confirm, setConfirm] = useState(false);
  const rows = def.fields.map((f) => ({ label: f.label, v: fieldText(f, entry.data[f.key]) })).filter((r) => r.v);
  return (
    <Modal open onClose={onClose} title={entry.title} subtitle={def.label} icon="book" size="lg"
      footer={
        <div className="flex flex-wrap justify-between gap-2 w-full">
          <span className="flex flex-wrap gap-2">
            {canEdit && (
              <Button variant="ghost" onClick={onEdit}>
                <Icon name="edit" size={16} />
                تعديل
              </Button>
            )}
            {canEdit && (confirm ? (
              <Button className="bg-danger! hover:bg-danger!" disabled={pending} onClick={onArchive}>تأكيد الحذف</Button>
            ) : (
              <Button variant="ghost" onClick={() => setConfirm(true)}>
                <Icon name="trash" size={16} />
                حذف
              </Button>
            ))}
          </span>
          {canUse && (
            <Button onClick={onUse}>
              <Icon name="plus" size={16} />
              استخدامه في خطة المشروع
            </Button>
          )}
        </div>
      }>
      <div className="flex flex-col gap-4">
        {entry.creator && (
          <Credit name={entry.creator.full_name} project={entry.origin?.name ?? null} at={entry.created_at}>
            <ThankButton kind="library" id={entry.id} count={entry.thanks} thanked={entry.thanked} own={own} />
          </Credit>
        )}
        {rows.length === 0 ? <Caption>بدون تفاصيل.</Caption> : (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 m-0">
            {rows.map((r) => (
              <div key={r.label} className="flex flex-col">
                <dt className="text-[13px] text-muted">{r.label}</dt>
                <dd className="m-0 text-[14.5px] whitespace-pre-line">{r.v}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="flex flex-col gap-2">
          <span className="font-semibold text-[14px]">التقييمات السابقة</span>
          {entry.ratings.length === 0 ? <Caption>لا تقييمات بعد.</Caption> : (
            <ul className="flex flex-col">
              {entry.ratings.map((r) => (
                <li key={r.project_id} className="border-t border-line first:border-t-0 py-2 flex flex-wrap items-center gap-2 text-[14px]">
                  <Badge tone={RATING_TONE[r.rating]}>{r.rating}</Badge>
                  <span className="font-semibold">{r.project?.name ?? "مشروع"}</span>
                  <span className="text-muted text-[13px]">{formatDate(r.rated_at.slice(0, 10))}</span>
                  {r.note && <span className="basis-full text-[13px] text-muted">{r.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
        {canRate && (
          <div className="rounded-[12px] border border-line p-3 flex flex-col gap-3">
            <Field label="تقييمك في هذا المشروع" hint="أ ممتاز · ب جيد · ج مقبول · د ضعيف">
              <div className="flex flex-wrap gap-2">
                {["أ", "ب", "ج", "د"].map((r) => <Pill key={r} on={rating === r} onClick={() => setRating(r)}>{r}</Pill>)}
              </div>
            </Field>
            <Field label="ملاحظة (اختياري)">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="ما الذي يفيد المشاريع القادمة؟" />
            </Field>
            <span>
              <Button variant="ghost" disabled={!rating || pending} onClick={() => onRate(rating, note)}>
                <Icon name="star" size={16} />
                حفظ التقييم
              </Button>
            </span>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** شكر صاحب الإضافة: اسمه ظاهر لكل من يستفيد منها */
function Credit({ name, project, at, children }: { name: string; project: string | null; at: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-[12px] bg-blue-tint p-3 flex flex-wrap gap-3 items-center">
      <Icon name="star" size={20} className="text-orange flex-none" />
      <div className="flex flex-col gap-0.5 min-w-0 flex-1">
        <span className="text-[14.5px]"><span className="text-muted">صاحب الفكرة: </span><b>{name}</b></span>
        <span className="text-[13px] text-muted">
          {project ? `من مشروع ${project} · ` : ""}{formatDate(at.slice(0, 10))} · شكراً على مشاركتها مع الجميع
        </span>
      </div>
      {children}
    </div>
  );
}
