"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Card, Caption } from "@/components/ui/Card";
import { Field, FormError, Input, Select, Textarea } from "@/components/settings/form";
import { SECTION_LABEL, STAGE_LABEL, type Section, type StageLevel } from "@/lib/roles";
import { COMMITTEES, RATINGS, type Committee } from "@/lib/team";
import type { DirectoryPerson } from "@/lib/data/team";
import { saveSupervisorProfile } from "@/app/(app)/people/actions";

const STAGES: StageLevel[] = ["primary", "intermediate", "secondary"];

export function PeopleDirectory({ people, canEdit, seesRatings }: { people: DirectoryPerson[]; canEdit: boolean; seesRatings: boolean }) {
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<StageLevel | "">("");
  const [pref, setPref] = useState<Committee | "">("");
  const [rating, setRating] = useState("");
  const [editing, setEditing] = useState<DirectoryPerson | null>(null);
  const router = useRouter();
  const shown = people.filter(
    (p) =>
      (!q.trim() || p.full_name.includes(q.trim()) || (p.phone ?? "").includes(q.trim())) &&
      (!stage || !p.stage_pref || p.stage_pref === stage) &&
      (!pref || p.committees.includes(pref)) &&
      (!rating || p.rating === rating),
  );
  const sel = "min-h-11 px-2 rounded-[12px] border border-line-strong bg-surface text-[14px]";
  return (
    <>
      <Card className="gap-3!">
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${seesRatings ? "tabs:grid-cols-4" : "tabs:grid-cols-3"} gap-2`}>
          <Input type="search" placeholder="ابحث بالاسم أو الجوال" aria-label="ابحث" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="المرحلة" value={stage} onChange={(e) => setStage(e.target.value as StageLevel | "")} className={sel}>
            <option value="">كل المراحل</option>
            {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </select>
          <select aria-label="اللجنة المفضلة" value={pref} onChange={(e) => setPref(e.target.value as Committee | "")} className={sel}>
            <option value="">كل اللجان المفضلة</option>
            {COMMITTEES.map((c) => <option key={c.key} value={c.key}>يفضّل {c.short}</option>)}
          </select>
          {seesRatings && (
            <select aria-label="التقييم" value={rating} onChange={(e) => setRating(e.target.value)} className={sel}>
              <option value="">كل التقييمات</option>
              {RATINGS.map((r) => <option key={r} value={r}>تقييم {r}</option>)}
            </select>
          )}
        </div>
        <span className="text-[13px] text-muted">يظهر {shown.length} من {people.length}</span>
      </Card>

      <Card>
        {shown.length === 0 ? (
          <Caption>{people.length === 0 ? "لا مشرفين بعد. يضيفهم مدير المشاريع من الإعدادات بدعوة ودور «مشرف»." : "لا نتائج بهذه الفلاتر."}</Caption>
        ) : (
          <ul className="m-0 p-0 list-none flex flex-col">
            {shown.map((p) => (
              <li key={p.user_id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3 border-t border-line first:border-t-0">
                <span className="w-10 h-10 rounded-full bg-accent-tint text-navy inline-flex items-center justify-center font-semibold flex-none">
                  {p.full_name.charAt(0)}
                </span>
                <span className="flex-1 min-w-[180px] flex flex-col gap-0.5">
                  <span className="font-semibold text-[15px]">{p.full_name}</span>
                  <span className="text-[13px] text-muted">
                    {p.stage_pref ? STAGE_LABEL[p.stage_pref] : "كل المراحل"}
                    {" · "}
                    {p.sections.includes("all") ? "القسمان" : p.sections.map((s) => SECTION_LABEL[s as Section]).join("، ")}
                    {p.committees.length > 0 && ` · يفضّل ${p.committees.map((c) => COMMITTEES.find((x) => x.key === c)?.short).join("، ")}`}
                  </span>
                  {p.busy && <span className="text-[13px] text-[#8f5a00]">مكلّف الآن في: {p.busy}</span>}
                </span>
                {p.phone && (
                  <a href={`tel:${p.phone}`} dir="ltr" className="text-[14px] min-h-10 inline-flex items-center gap-1">
                    <Icon name="phone" size={16} />
                    {p.phone}
                  </a>
                )}
                {seesRatings && (p.rating ? <Badge tone="info">تقييم {p.rating}</Badge> : <Badge>بلا تقييم</Badge>)}
                {canEdit && (
                  <Button variant="ghost" onClick={() => setEditing(p)}>
                    <Icon name="edit" size={18} />
                    تعديل
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {editing && (
        <EditDialog
          p={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

function EditDialog({ p, onClose, onDone }: { p: DirectoryPerson; onClose: () => void; onDone: () => void }) {
  const [stage, setStage] = useState<StageLevel | "">(p.stage_pref ?? "");
  const [committees, setCommittees] = useState<Committee[]>(p.committees);
  const [rating, setRating] = useState(p.rating ?? "");
  const [notes, setNotes] = useState(p.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal
      open
      onClose={onClose}
      icon="id-card"
      title={p.full_name}
      subtitle="ملفه في دليل المشرفين"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await saveSupervisorProfile({
                  user_id: p.user_id,
                  stage_pref: stage || null,
                  committees,
                  rating: (rating || null) as "أ" | null,
                  notes,
                });
                if (!r.ok) return setError(r.error);
                onDone();
              })
            }
          >
            <Icon name="check" size={18} />
            {pending ? "جارٍ الحفظ…" : "حفظ"}
          </Button>
        </>
      }
    >
      <FormError error={error} />
      <Field label="المرحلة المفضلة">
        <Select value={stage} onChange={(e) => setStage(e.target.value as StageLevel | "")}>
          <option value="">كل المراحل</option>
          {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
        </Select>
      </Field>
      <div role="group" aria-label="اللجان المفضلة" className="flex flex-col gap-2">
        <span className="text-[14px] font-semibold">اللجان المفضلة</span>
        <div className="flex flex-wrap gap-2">
          {COMMITTEES.map((c) => {
            const on = committees.includes(c.key);
            return (
              <button
                key={c.key}
                type="button"
                aria-pressed={on}
                onClick={() => setCommittees((x) => (on ? x.filter((y) => y !== c.key) : [...x, c.key]))}
                className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-full text-[14px] font-semibold border cursor-pointer ${
                  on ? "bg-blue text-white border-blue" : "bg-surface border-line-strong"
                }`}
              >
                <Icon name={on ? "check" : c.icon} size={16} />
                {c.short}
              </button>
            );
          })}
        </div>
      </div>
      <Field label="التقييم">
        <Select value={rating} onChange={(e) => setRating(e.target.value)}>
          <option value="">بلا تقييم</option>
          {RATINGS.map((r) => <option key={r} value={r}>{r}</option>)}
        </Select>
      </Field>
      <Field label="ملاحظات (سرية: للإدارة العليا ومدير المشاريع ومن تمنحه رؤية التقييمات)">
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <Caption>البيانات الحساسة (الهوية والآيبان وغيرها) تُضاف لاحقاً بصلاحية منفصلة.</Caption>
    </Modal>
  );
}
