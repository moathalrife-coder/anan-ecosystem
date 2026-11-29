"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Select } from "./form";
import { APPROVAL_POINTS, optionLabel, ruleFor, type RuleKey, type RuleRow } from "@/lib/approvals";
import { setApprovalRule } from "@/app/(app)/settings/actions";

/**
 * صلاحيات الاعتماد: لكل نقطة قاعدة عامة، واستثناءات لمشاريع بعينها.
 * أول خيار في كل نقطة هو المتفق عليه في ملف التسليم.
 */
export function ApprovalRules({ rules, projects, canEdit }: {
  rules: RuleRow[];
  projects: { id: string; name: string }[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const perProject = APPROVAL_POINTS.filter((p) => p.perProject);
  const [ex, setEx] = useState<{ project: string; key: RuleKey; value: string }>({ project: "", key: perProject[0].key, value: "" });
  const name = (id: string) => projects.find((p) => p.id === id)?.name ?? "مشروع";

  const save = (key: RuleKey, projectId: string | null, value: string | null, msg: string, after?: () => void) =>
    start(async () => {
      setError(null);
      setNotice(null);
      const r = await setApprovalRule(key, projectId, value);
      if (!r.ok) return setError(r.error);
      setNotice(msg);
      after?.();
      router.refresh();
    });

  const exPoint = APPROVAL_POINTS.find((p) => p.key === ex.key)!;
  const exGeneral = ruleFor(rules, ex.key, null);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardTitle>
          <Icon name="shield" size={24} className="text-blue" />
          صلاحيات الاعتماد
        </CardTitle>
        <Caption>
          من يعتمد كل خطوة. الخيار الأول في كل نقطة هو المتفق عليه، والتعديل يسري فوراً على المشاريع الجديدة والقائمة، ويُسجَّل في سجل التدقيق.
          الطلبات المعلّقة الآن تبقى عند من وصلته.
        </Caption>
        <Caption>
          ثابت لا يتغير: فصل البنين عن البنات، ولا يعتمد أحد طلبه بنفسه، ومدير المشاريع يعتمد دائماً، ولا صرف فوق المتبقي في البند.
        </Caption>
        <FormError error={error} />
        {notice && <p role="status" className="m-0 text-[14px] text-success">{notice}</p>}
      </Card>

      {APPROVAL_POINTS.map((pt) => {
        const cur = ruleFor(rules, pt.key, null);
        const exceptions = rules.filter((r) => r.key === pt.key && r.project_id);
        return (
          <Card key={pt.key}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <CardTitle>{pt.label}</CardTitle>
              {cur !== pt.options[0].value && <Badge tone="info">معدّلة</Badge>}
            </div>
            <Caption>{pt.hint}</Caption>
            <fieldset className="m-0 p-0 border-0 flex flex-col gap-2" disabled={!canEdit || pending}>
              <legend className="sr-only">{pt.label}</legend>
              {pt.options.map((o, i) => {
                const on = cur === o.value;
                return (
                  <label key={o.value}
                    className={`flex items-center gap-3 min-h-12 px-3 rounded-[12px] border cursor-pointer has-[:disabled]:cursor-default ${on ? "border-blue bg-blue-tint" : "border-line"}`}>
                    <input type="radio" name={pt.key} checked={on} className="w-5 h-5 accent-[var(--color-blue)] flex-none"
                      onChange={() => save(pt.key, null, o.value, `«${pt.label}»: ${o.label}.`)} />
                    <span className="flex-1 text-[15px] text-navy">{o.label}</span>
                    {i === 0 && <span className="text-[13px] text-muted whitespace-nowrap">المتفق عليه</span>}
                  </label>
                );
              })}
            </fieldset>
            {exceptions.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="m-0 text-[13px] font-semibold text-muted">مستثناة من القاعدة</p>
                <ul className="m-0 p-0 list-none flex flex-col">
                  {exceptions.map((r) => (
                    <li key={r.project_id} className="border-t border-line first:border-t-0 flex flex-wrap items-center gap-x-3 gap-y-1 min-h-12 py-1">
                      <span className="flex-1 min-w-[160px] flex flex-col">
                        <span className="text-[15px] font-semibold">{name(r.project_id!)}</span>
                        <span className="text-[13px] text-muted">{optionLabel(pt.key, r.value)}</span>
                      </span>
                      {canEdit && (
                        <Button variant="link" disabled={pending}
                          onClick={() => save(pt.key, r.project_id, null, `رجع «${name(r.project_id!)}» للقاعدة العامة.`)}>
                          إلغاء الاستثناء
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        );
      })}

      {canEdit && (
        <Card>
          <CardTitle>
            <Icon name="plus" size={22} className="text-blue" />
            استثناء مشروع
          </CardTitle>
          <Caption>لمشروع يحتاج غير القاعدة العامة، مثل أن ينفّذ قائد المشروع المناقلات مباشرة.</Caption>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="المشروع">
              <Select value={ex.project} onChange={(e) => setEx({ ...ex, project: e.target.value })}>
                <option value="">اختر المشروع</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
            <Field label="نقطة الاعتماد">
              <Select value={ex.key} onChange={(e) => setEx({ ...ex, key: e.target.value as RuleKey, value: "" })}>
                {perProject.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </Select>
            </Field>
            <Field label="من يعتمد فيه">
              <Select value={ex.value} onChange={(e) => setEx({ ...ex, value: e.target.value })}>
                <option value="">اختر</option>
                {exPoint.options.filter((o) => o.value !== exGeneral).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
          </div>
          <div>
            <Button disabled={pending || !ex.project || !ex.value}
              onClick={() => save(ex.key, ex.project, ex.value, `«${name(ex.project)}»: ${exPoint.label} صارت «${optionLabel(ex.key, ex.value)}».`,
                () => setEx({ ...ex, project: "", value: "" }))}>
              <Icon name="check" size={16} />
              حفظ الاستثناء
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
