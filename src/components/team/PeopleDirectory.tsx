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
import { openSensitive, saveSupervisorProfile } from "@/app/(app)/people/actions";
import type { Sensitive, SensitiveStatus } from "@/lib/data/sensitive";
import { DOC_KIND_LABEL, formatIban } from "@/lib/sensitive";

const STAGES: StageLevel[] = ["primary", "intermediate", "secondary"];

export function PeopleDirectory({ people, canEdit, seesRatings, sensitive }: {
  people: DirectoryPerson[]; canEdit: boolean; seesRatings: boolean;
  /** حالة البيانات الحساسة لمن يحق له فتحها، و null لغيره */
  sensitive: SensitiveStatus[] | null;
}) {
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<StageLevel | "">("");
  const [pref, setPref] = useState<Committee | "">("");
  const [rating, setRating] = useState("");
  const [editing, setEditing] = useState<DirectoryPerson | null>(null);
  const [opening, setOpening] = useState<DirectoryPerson | null>(null);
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
                {sensitive && (
                  <Button variant="ghost" onClick={() => setOpening(p)}
                    aria-label={`البيانات الحساسة: ${p.full_name}`}>
                    <Icon name="lock" size={18} />
                    {(() => {
                      const st = sensitive.find((x) => x.user_id === p.user_id);
                      return st && st.filled + st.docs > 0 ? "البيانات" : "لم يعبّئ بياناته";
                    })()}
                  </Button>
                )}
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

      {opening && <SensitiveDialog p={opening} onClose={() => setOpening(null)} />}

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
      <Caption>البيانات الحساسة (الهوية والآيبان وغيرها) يعبّئها المشرف بنفسه من «بياناتي»، وتُفتح من زر «البيانات».</Caption>
    </Modal>
  );
}

/** البيانات الحساسة لمشرف: تُجلب عند الفتح فقط، والقاعدة تسجّل الفتح باسمك */
function SensitiveDialog({ p, onClose }: { p: DirectoryPerson; onClose: () => void }) {
  const [state, setState] = useState<{ data?: Sensitive; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const rows: [string, string | null][] = state?.data
    ? [
        ["رقم الهوية أو الإقامة", state.data.national_id],
        ["الآيبان", state.data.iban && formatIban(state.data.iban)],
        ["رقم الجواز", state.data.passport],
        ["تاريخ الميلاد", state.data.birth_date],
      ]
    : [];
  return (
    <Modal open onClose={onClose} icon="lock" title={p.full_name} subtitle="البيانات الحساسة"
      footer={<Button variant="ghost" onClick={onClose}>إغلاق</Button>}>
      {!state ? (
        <>
          <Caption>هذه بيانات سرية. فتحك لها يُسجَّل في سجل التدقيق باسمك ووقته.</Caption>
          <div>
            <Button disabled={pending}
              onClick={() => start(async () => {
                const r = await openSensitive(p.user_id);
                setState(r.ok ? { data: r.data } : { error: r.error });
              })}>
              <Icon name="view" size={18} />
              {pending ? "جارٍ الفتح…" : "اعرض البيانات"}
            </Button>
          </div>
        </>
      ) : state.error ? (
        <FormError error={state.error} />
      ) : state.data && rows.every(([, v]) => !v) && state.data.docs.length === 0 ? (
        <Caption>لم يعبّئ بياناته بعد. يعبّئها بنفسه من «حسابي» ثم «بياناتي».</Caption>
      ) : (
        <>
          <dl className="m-0 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
            {rows.map(([k, v]) => (
              <div key={k} className={`flex flex-col gap-0.5 ${k === "الآيبان" ? "sm:col-span-2" : ""}`}>
                <dt className="text-[13px] text-muted">{k}</dt>
                <dd className="m-0 text-[15px] font-semibold whitespace-nowrap select-all" dir={v ? "ltr" : undefined} style={{ textAlign: "right" }}>
                  {v ?? <span className="text-muted font-normal">غير مُدخل</span>}
                </dd>
              </div>
            ))}
          </dl>
          {state.data && state.data.docs.length > 0 && (
            <ul className="m-0 p-0 list-none flex flex-col border-t border-line pt-2">
              {state.data.docs.map((d) => (
                <li key={d.path} className="flex items-center gap-2 py-1.5">
                  <Icon name={d.name.toLowerCase().endsWith(".pdf") ? "pdf" : "image"} size={18} className="text-blue" />
                  <span className="flex-1 min-w-0 text-[14px]">{DOC_KIND_LABEL[d.kind]}</span>
                  {d.url && (
                    <a href={d.url} target="_blank" rel="noreferrer" className="text-[14px] min-h-10 inline-flex items-center gap-1">
                      <Icon name="view" size={16} />
                      عرض
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Modal>
  );
}
