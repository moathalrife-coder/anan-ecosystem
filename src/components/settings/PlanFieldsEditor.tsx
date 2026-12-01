"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { CoreMark, FormError, OptMark } from "./form";
import { resetPlanFieldRules, setPlanFieldRule } from "@/app/(app)/settings/actions";
import { COMMITTEES, type Committee } from "@/lib/team";
import { MEETING_KEY, PLAN_PARTS, withRules, type FieldRule } from "@/lib/plans";

/** «حقول خطط اللجان»: يختار مدير المشاريع الأساسي والاختياري لكل جزء في كل لجنة */
export function PlanFieldsEditor({ rules, canEdit }: { rules: FieldRule[]; canEdit: boolean }) {
  const router = useRouter();
  const [committee, setCommittee] = useState<Committee>(COMMITTEES[0].key);
  const [local, setLocal] = useState<FieldRule[]>(rules);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const defaults = PLAN_PARTS[committee];
  const parts = withRules(committee, defaults, local);
  const changed = local.filter((r) => r.committee === committee).length;

  const set = (part: string, field: string, core: boolean) => {
    const prev = local;
    setLocal((l) => [...l.filter((r) => !(r.committee === committee && r.part === part && r.field_key === field)),
      { committee, part, field_key: field, core }]);
    start(async () => {
      setError(null);
      const r = await setPlanFieldRule({ committee, part, field, core });
      if (!r.ok) { setError(r.error); setLocal(prev); } else router.refresh();
    });
  };

  return (
    <Card>
      <div className="flex flex-wrap justify-between items-center gap-2">
        <CardTitle>
          <Icon name="checklist" size={24} className="text-blue" />
          حقول خطط اللجان
        </CardTitle>
        {canEdit && changed > 0 && (
          <Button variant="ghost" disabled={pending} onClick={() => start(async () => {
            setError(null);
            const r = await resetPlanFieldRules(committee);
            if (!r.ok) setError(r.error);
            else { setLocal((l) => l.filter((x) => x.committee !== committee)); router.refresh(); }
          })}>
            <Icon name="back" size={18} />
            إرجاع هذه اللجنة للافتراضي
          </Button>
        )}
      </div>
      <Caption>
        الأساسي يظهر دائماً في نوافذ الخطة بمربع برتقالي، والاختياري مطوي تحت «تفاصيل إضافية». المشرف يحفظ متى شاء، لكن لا يُرفع الجزء
        للاعتماد حتى يكتمل الأساسي في كل بنوده. التغيير يسري فوراً على كل المشاريع، فإذا صار حقل أساسياً ظهرت «ناقص» على البنود القديمة التي
        تخلو منه. والعنوان أساسي دائماً.
      </Caption>
      <p className="m-0 flex items-center gap-2 text-[13px] text-muted">
        <span className="inline-flex items-center gap-2"><CoreMark /> أساسي</span>
        <span className="inline-flex items-center gap-2 ms-3"><OptMark /> اختياري</span>
      </p>

      <div className="flex gap-2 overflow-x-auto pb-1 [&>button]:flex-none [&>button]:whitespace-nowrap">
        {COMMITTEES.map((c) => (
          <Pill key={c.key} on={committee === c.key} onClick={() => setCommittee(c.key)}>{c.short}</Pill>
        ))}
      </div>
      <FormError error={error} />

      <div className="flex flex-col gap-3">
        {parts.map((p, pi) => {
          const base = defaults[pi];
          const rows = [
            ...(p.meeting ? [{ key: MEETING_KEY, label: "اللقاء", core: !!p.meetingCore, def: !!base.meetingCore }] : []),
            ...p.fields.map((f, fi) => ({ key: f.key, label: f.label, core: !!f.core, def: !!base.fields[fi].core })),
          ];
          return (
            <section key={p.key} className="rounded-[16px] border border-line p-3 flex flex-col gap-2">
              <h3 className="m-0 font-display text-[16px] text-navy">{p.label}</h3>
              <ul className="m-0 p-0 list-none flex flex-col">
                <li className="flex flex-wrap items-center gap-2 py-2 border-t border-line first:border-t-0">
                  <span className="flex-1 min-w-[140px] inline-flex items-center gap-2 text-[14px] font-semibold"><CoreMark />{p.titleLabel}</span>
                  <span className="text-[13px] text-muted">أساسي دائماً</span>
                </li>
                {rows.map((r) => (
                  <li key={r.key} className="flex flex-wrap items-center gap-2 py-2 border-t border-line">
                    <span className="flex-1 min-w-[140px] inline-flex items-center gap-2 text-[14px] font-semibold">
                      {r.core ? <CoreMark /> : <OptMark />}
                      {r.label}
                      {r.core !== r.def && <span className="text-[12px] font-normal text-muted">(معدّل)</span>}
                    </span>
                    <span className="flex gap-2">
                      <Pill on={r.core} disabled={!canEdit || pending} onClick={() => !r.core && set(p.key, r.key, true)}>أساسي</Pill>
                      <Pill on={!r.core} disabled={!canEdit || pending} onClick={() => r.core && set(p.key, r.key, false)}>اختياري</Pill>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {!canEdit && <Caption>التعديل لمدير المشاريع.</Caption>}
    </Card>
  );
}
