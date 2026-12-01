"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Input, Select } from "@/components/settings/form";
import { SECTION_LABEL, STAGE_LABEL, type Section, type StageLevel } from "@/lib/roles";
import { COMMITTEES, type Committee } from "@/lib/team";
import type { DirectoryPerson, EvalAccess, EvalScope } from "@/lib/data/team";
import { grantEvalAccess, revokeEvalAccess } from "@/app/(app)/people/actions";

const SCOPES: { key: EvalScope; label: string }[] = [
  { key: "all", label: "كل المشرفين" },
  { key: "section", label: "مشرفو قسم" },
  { key: "stage", label: "مشرفو مرحلة" },
  { key: "committee", label: "مشرفو لجنة" },
  { key: "person", label: "أشخاص محددون" },
];
const STAGES: StageLevel[] = ["primary", "intermediate", "secondary"];

function scopeText(a: EvalAccess) {
  switch (a.scope) {
    case "all": return "كل المشرفين";
    case "section": return `مشرفو قسم ${SECTION_LABEL[a.section!]}`;
    case "stage": return `مشرفو ${STAGE_LABEL[a.stage_level!]}`;
    case "committee": return `مشرفو ${COMMITTEES.find((c) => c.key === a.committee)?.label ?? ""}`;
    case "person": return a.person ?? "";
  }
}

/** مدير المشاريع: من يرى تقييمات المشرفين وملاحظاته عليهم (سرية لغير الإدارة) */
export function EvalAccessManager({ grants, staff, people }: { grants: EvalAccess[]; staff: { id: string; full_name: string }[]; people: DirectoryPerson[] }) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const byGrantee = new Map<string, EvalAccess[]>();
  for (const g of grants) byGrantee.set(g.grantee_id, [...(byGrantee.get(g.grantee_id) ?? []), g]);
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex-1 min-w-[200px] flex flex-col gap-0.5">
          <CardTitle>من يرى التقييمات</CardTitle>
          <Caption>التقييمات وملاحظاتك سرية للإدارة العليا ومدير المشاريع. امنح غيرهم رؤيتها بنطاق محدد.</Caption>
        </span>
        <Button variant="ghost" onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} />
          منح رؤية
        </Button>
      </div>
      <FormError error={error} />
      {byGrantee.size === 0 ? (
        <Caption>لم تمنح أحداً بعد.</Caption>
      ) : (
        <ul className="m-0 p-0 list-none flex flex-col">
          {[...byGrantee.values()].map((list) => (
            <li key={list[0].grantee_id} className="flex flex-col gap-2 py-3 border-t border-line first:border-t-0">
              <span className="font-semibold text-[15px]">{list[0].grantee}</span>
              <span className="flex flex-wrap gap-2">
                {list.map((a) => (
                  <span key={a.id} className="inline-flex items-center gap-1 min-h-10 ps-3 pe-1 rounded-full bg-surface-2 text-[14px]">
                    {scopeText(a)}
                    <button
                      type="button"
                      aria-label={`سحب رؤية ${scopeText(a)}`}
                      disabled={pending}
                      onClick={() => start(async () => {
                        setError(null);
                        const r = await revokeEvalAccess(a.id);
                        if (!r.ok) return setError(r.error);
                        router.refresh();
                      })}
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-muted hover:bg-line cursor-pointer"
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <GrantDialog staff={staff} people={people} onClose={() => setAdding(false)} onDone={() => { setAdding(false); router.refresh(); }} />
      )}
    </Card>
  );
}

function GrantDialog({ staff, people, onClose, onDone }: {
  staff: { id: string; full_name: string }[]; people: DirectoryPerson[]; onClose: () => void; onDone: () => void;
}) {
  const [grantee, setGrantee] = useState("");
  const [scope, setScope] = useState<EvalScope>("all");
  const [section, setSection] = useState<Section | "">("");
  const [stage, setStage] = useState<StageLevel | "">("");
  const [committee, setCommittee] = useState<Committee | "">("");
  const [picked, setPicked] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const list = people.filter((p) => p.user_id !== grantee && (!q.trim() || p.full_name.includes(q.trim())));
  return (
    <Modal
      open
      onClose={onClose}
      icon="lock"
      title="منح رؤية التقييمات"
      subtitle="يرى التقييم والملاحظات للمشرفين في النطاق الذي تختاره، داخل قسمه فقط"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button
            disabled={pending || !grantee}
            onClick={() => start(async () => {
              setError(null);
              const r = await grantEvalAccess({
                grantee_id: grantee, scope,
                section: section || null, stage_level: stage || null, committee: committee || null,
                person_ids: scope === "person" ? picked : [],
              });
              if (!r.ok) return setError(r.error);
              onDone();
            })}
          >
            <Icon name="check" size={18} />
            {pending ? "جارٍ الحفظ…" : "منح"}
          </Button>
        </>
      }
    >
      <FormError error={error} />
      <Field label="الشخص">
        <Select value={grantee} onChange={(e) => setGrantee(e.target.value)}>
          <option value="">اختر</option>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
        </Select>
      </Field>
      <Field label="يرى تقييمات">
        <Select value={scope} onChange={(e) => setScope(e.target.value as EvalScope)}>
          {SCOPES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </Select>
      </Field>
      {scope === "section" && (
        <Field label="القسم">
          <Select value={section} onChange={(e) => setSection(e.target.value as Section | "")}>
            <option value="">اختر</option>
            {(["boys", "girls"] as Section[]).map((s) => <option key={s} value={s}>{SECTION_LABEL[s]}</option>)}
          </Select>
        </Field>
      )}
      {scope === "stage" && (
        <Field label="المرحلة المفضلة للمشرف">
          <Select value={stage} onChange={(e) => setStage(e.target.value as StageLevel | "")}>
            <option value="">اختر</option>
            {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </Select>
        </Field>
      )}
      {scope === "committee" && (
        <Field label="اللجنة المفضلة للمشرف">
          <Select value={committee} onChange={(e) => setCommittee(e.target.value as Committee | "")}>
            <option value="">اختر</option>
            {COMMITTEES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </Select>
        </Field>
      )}
      {scope === "person" && (
        <div role="group" aria-label="المشرفون" className="flex flex-col gap-2">
          <Input type="search" placeholder="ابحث بالاسم" aria-label="ابحث" value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="text-[13px] text-muted">اخترت {picked.length}</span>
          <ul className="m-0 p-0 list-none flex flex-col max-h-[40vh] overflow-y-auto">
            {list.map((p) => {
              const on = picked.includes(p.user_id);
              return (
                <li key={p.user_id}>
                  <label className="flex items-center gap-3 min-h-11 cursor-pointer">
                    <input type="checkbox" checked={on} onChange={() => setPicked((x) => (on ? x.filter((y) => y !== p.user_id) : [...x, p.user_id]))} className="w-5 h-5 accent-[var(--color-primary-soft)]" />
                    <span className="text-[15px]">{p.full_name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Modal>
  );
}
