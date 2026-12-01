"use client";

import { stageLarge } from "@/lib/stage";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Group, Input, Select, Textarea } from "@/components/settings/form";
import { deleteDraft, saveProposal, submitProposal, uploadAttachment, removeAttachment } from "@/app/(app)/projects/proposals/actions";
import { COMMITTEE_LINES, GENERAL_LINES, total, type BudgetLine } from "@/lib/proposals";
import { SECTION_LABEL, STAGE_LABEL, type RoleAssignment, type Section, type StageLevel } from "@/lib/roles";
import { ChainPath, firstStepFor } from "./ChainPath";

export type TypeOption = { id: string; name: string; auto_budget_lines: string[]; options: string[] };
export type ProposalDraft = {
  id?: string;
  section: Section;
  stage_level: StageLevel;
  type_id: string | null;
  name: string;
  starts_on: string | null;
  ends_on: string | null;
  meetings_count: number | null;
  target_count: number | null;
  weekly_assignments: boolean;
  idea: string | null;
  goals: string | null;
  budget: BudgetLine[];
  attachments: { name: string; path: string; url?: string }[];
  status?: string;
  step?: string | null;
};

const fmt = (n: number) => new Intl.NumberFormat("ar-SA-u-nu-latn").format(n);

/** يبني بنود الميزانية: بنود اللجان، ثم بنود النوع، ثم البنود العامة، مع الإبقاء على ما أُدخل */
function buildBudget(prev: BudgetLine[], type: TypeOption | undefined, keepType?: string[]) {
  const amt = (name: string) => prev.find((l) => l.name === name);
  const typeNames = keepType ?? type?.auto_budget_lines ?? [];
  return [
    ...COMMITTEE_LINES.map((c) => ({ name: c.name, group: "committee" as const, note: amt(c.name)?.note ?? "", amount: amt(c.name)?.amount ?? 0 })),
    ...typeNames.map((n) => ({ name: n, group: "type" as const, note: amt(n)?.note ?? "", amount: amt(n)?.amount ?? 0 })),
    ...GENERAL_LINES.map((n) => ({ name: n, group: "general" as const, note: amt(n)?.note ?? "", amount: amt(n)?.amount ?? 0 })),
  ];
}

export function ProposalForm({
  initial,
  types,
  assignments,
  returnNotes,
  skipTop = false,
}: {
  initial: ProposalDraft;
  types: TypeOption[];
  assignments: RoleAssignment[];
  returnNotes?: { card?: string | null; budget?: string | null; by?: string };
  skipTop?: boolean;
}) {
  const router = useRouter();
  const [v, setV] = useState<ProposalDraft>(() => ({
    ...initial,
    budget: initial.budget.length
      ? buildBudget(initial.budget, undefined, initial.budget.filter((l) => l.group === "type").map((l) => l.name))
      : buildBudget([], types.find((t) => t.id === initial.type_id)),
  }));
  const [id, setId] = useState(initial.id);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(initial.id ? "محفوظة" : null);
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = useRef(false);

  const type = types.find((t) => t.id === v.type_id);
  const typeLinesAll = Array.from(new Set([...(type?.auto_budget_lines ?? []), ...v.budget.filter((l) => l.group === "type").map((l) => l.name)]));
  const sum = total(v.budget);
  const set = <K extends keyof ProposalDraft>(k: K, val: ProposalDraft[K]) => {
    dirty.current = true;
    setSaved(null);
    setV((o) => ({ ...o, [k]: val }));
  };

  const payload = useMemo(
    () => ({
      id,
      section: v.section,
      stage_level: v.stage_level,
      type_id: v.type_id,
      name: v.name,
      starts_on: v.starts_on || null,
      ends_on: v.ends_on || null,
      meetings_count: v.meetings_count,
      target_count: v.target_count,
      weekly_assignments: v.weekly_assignments,
      idea: v.idea || null,
      goals: v.goals || null,
      budget: v.budget.map((l) => ({ ...l, amount: Number(l.amount) || 0 })),
    }),
    [id, v],
  );

  async function persist(): Promise<string | null> {
    const r = await saveProposal(payload);
    if (!r.ok) {
      setError(r.error);
      return null;
    }
    dirty.current = false;
    setSaved("حُفظت المسودة تلقائياً");
    if (!id && r.id) {
      setId(r.id);
      window.history.replaceState(null, "", `/projects/proposals/${r.id}`);
    }
    return r.id ?? id ?? null;
  }

  // حفظ تلقائي بعد التوقف عن الكتابة
  useEffect(() => {
    if (!dirty.current || v.name.trim().length < 2) return;
    const t = setTimeout(() => {
      start(async () => {
        setError(null);
        await persist();
      });
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload]);

  const missingCard =
    !v.name.trim() || !v.type_id || !v.starts_on || !v.ends_on || !v.target_count || (v.idea ?? "").trim().length < 3;
  const missingGoals = (v.goals ?? "").trim().length < 3;
  const checks = [
    { text: "بيانات البطاقة الإلزامية", ok: !missingCard },
    { text: "أهداف المشروع", ok: !missingGoals },
    { text: sum > 0 ? "الميزانية التقديرية" : "الميزانية التقديرية (لم تُدخل بعد)", ok: sum > 0 },
  ];
  const ready = checks.every((c) => c.ok);
  const sectionOptions: Section[] = ["boys", "girls"];
  const first = firstStepFor(assignments, v.section, v.stage_level, skipTop);

  const lineRow = (l: BudgetLine, i: number) => (
    <div key={l.name} className="grid grid-cols-[minmax(0,1fr)_120px] sm:grid-cols-[150px_minmax(0,1fr)_140px] gap-2 items-center py-2 border-t border-line first:border-t-0">
      <span className="font-semibold text-[14px]">{l.name}</span>
      <Input
        aria-label={`ملاحظة ${l.name}`}
        placeholder="ملاحظة (اختياري)"
        value={l.note ?? ""}
        onChange={(e) => set("budget", v.budget.map((x, k) => (k === i ? { ...x, note: e.target.value } : x)))}
        className="hidden sm:block"
      />
      <Input
        aria-label={`مبلغ ${l.name}`}
        type="number"
        inputMode="numeric"
        min={0}
        dir="ltr"
        className="text-left"
        value={l.amount ? String(l.amount) : ""}
        placeholder="0"
        onChange={(e) => set("budget", v.budget.map((x, k) => (k === i ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x)))}
      />
    </div>
  );

  return (
    <div className="flex flex-col tabs:flex-row gap-4 items-start">
      <div className="flex-1 min-w-0 w-full flex flex-col gap-4">
        {returnNotes && (returnNotes.card || returnNotes.budget) && (
          <div role="alert" className="rounded-[12px] bg-warning-bg text-[#8f5a00] p-3.5 text-[14px] leading-[22px] flex gap-2">
            <Icon name="warning" size={20} className="flex-none mt-0.5" />
            <div className="flex flex-col gap-1">
              <b>أُعيد المقترح للتعديل{returnNotes.by ? ` من ${returnNotes.by}` : ""}</b>
              {returnNotes.card && <span>على البطاقة: {returnNotes.card}</span>}
              {returnNotes.budget && <span>على الميزانية: {returnNotes.budget}</span>}
            </div>
          </div>
        )}
        <FormError error={error} />

        <Card>
          <CardTitle>
            <span className="w-7 h-7 rounded-full bg-blue-tint text-blue inline-flex items-center justify-center text-[13px]">1</span>
            بطاقة المشروع
          </CardTitle>
          <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
            <Field label="اسم المشروع *">
              <Input value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="مثل: أشبال عنان 7" />
            </Field>
            <Field label="نوع المشروع *" hint="الأنواع وبنودها التلقائية تُدار من الإعدادات">
              <Select
                value={v.type_id ?? ""}
                onChange={(e) => {
                  const t = types.find((x) => x.id === e.target.value);
                  dirty.current = true;
                  setSaved(null);
                  setV((o) => ({ ...o, type_id: t?.id ?? null, budget: buildBudget(o.budget, t) }));
                }}
              >
                <option value="">اختر النوع</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="القسم *">
              <Select value={v.section} onChange={(e) => set("section", e.target.value as Section)} disabled={!!initial.status && initial.status !== "draft"}>
                {sectionOptions.map((s) => (
                  <option key={s} value={s}>{SECTION_LABEL[s]}</option>
                ))}
              </Select>
            </Field>
            <Field label="المرحلة الدراسية *">
              <Select value={v.stage_level} onChange={(e) => set("stage_level", e.target.value as StageLevel)}>
                {(Object.keys(STAGE_LABEL) as StageLevel[]).map((s) => (
                  <option key={s} value={s}>{STAGE_LABEL[s]}</option>
                ))}
              </Select>
            </Field>
            <Field label="تاريخ البداية *">
              <Input type="date" value={v.starts_on ?? ""} onChange={(e) => set("starts_on", e.target.value || null)} />
            </Field>
            <Field label="تاريخ النهاية *">
              <Input type="date" value={v.ends_on ?? ""} min={v.starts_on ?? undefined} onChange={(e) => set("ends_on", e.target.value || null)} />
            </Field>
            <Field label="عدد اللقاءات">
              <Input type="number" inputMode="numeric" min={0} value={v.meetings_count ?? ""} onChange={(e) => set("meetings_count", e.target.value ? Math.max(0, Number(e.target.value)) : null)} />
            </Field>
            <Field label="العدد المستهدف من المشاركين *">
              <Input type="number" inputMode="numeric" min={0} value={v.target_count ?? ""} onChange={(e) => set("target_count", e.target.value ? Math.max(0, Number(e.target.value)) : null)} />
            </Field>
          </div>
          <Group label="تكليفات أسبوعية بين اللقاءات" hint="يؤديها المشاركون خلال الأسبوع ويتابعها المشرفون، وتظهر في تبويب المشاركين.">
            <div className="flex flex-wrap gap-2">
              <Pill on={v.weekly_assignments} onClick={() => set("weekly_assignments", true)}>مفعّلة</Pill>
              <Pill on={!v.weekly_assignments} onClick={() => set("weekly_assignments", false)}>بدون تكليفات</Pill>
            </div>
          </Group>
          <Field label="فكرة المشروع باختصار *">
            <Textarea value={v.idea ?? ""} onChange={(e) => set("idea", e.target.value)} />
          </Field>
          <Field label="أهداف المشروع *">
            <Textarea value={v.goals ?? ""} onChange={(e) => set("goals", e.target.value)} />
          </Field>
        </Card>

        <Card>
          <div className="flex flex-wrap justify-between items-center gap-2">
            <CardTitle>
              <span className="w-7 h-7 rounded-full bg-blue-tint text-blue inline-flex items-center justify-center text-[13px]">2</span>
              الميزانية التقديرية
            </CardTitle>
            <span className="text-[13px] text-muted">بالريال السعودي</span>
          </div>
          <Group label="بنود حسب طبيعة المشروع" hint="تتفعّل تلقائياً حسب نوع المشروع، وتقدر تعدّلها.">
            <div className="flex flex-wrap gap-2">
              {Array.from(new Set([...typeLinesAll, "السكن", "التنقل", "الزيارات", "استئجار المكان"])).map((n) => {
                const on = v.budget.some((l) => l.group === "type" && l.name === n);
                return (
                  <Pill
                    key={n}
                    on={on}
                    onClick={() => {
                      const keep = v.budget.filter((l) => l.group === "type").map((l) => l.name);
                      set("budget", buildBudget(v.budget.filter((l) => !(on && l.name === n)), undefined, on ? keep.filter((x) => x !== n) : [...keep, n]));
                    }}
                  >
                    {n}
                  </Pill>
                );
              })}
            </div>
          </Group>
          <div className="flex flex-col">
            <span className="text-[14px] font-semibold text-muted pt-1">بنود اللجان</span>
            {v.budget.map((l, i) => (l.group === "committee" ? lineRow(l, i) : null))}
          </div>
          <div className="flex flex-col">
            <span className="text-[14px] font-semibold text-muted pt-1">بنود عامة</span>
            {v.budget.map((l, i) => (l.group !== "committee" ? lineRow(l, i) : null))}
          </div>
          <div className="flex flex-wrap justify-between items-center gap-2 bg-navy text-white rounded-[12px] px-4 py-3">
            <span className="font-semibold">الإجمالي التقديري</span>
            <span className="font-display text-[20px] font-semibold">{fmt(sum)} ر.س</span>
            <span className="w-full text-[13px] text-white/75">
              {sum > 0 && v.target_count ? `حوالي ${fmt(Math.round(sum / v.target_count))} ر.س للمشارك الواحد` : "تكلفة المشارك تُحسب بعد إدخال العدد المستهدف"}
            </span>
          </div>
        </Card>

        <Card>
          <CardTitle>
            <span className="w-7 h-7 rounded-full bg-blue-tint text-blue inline-flex items-center justify-center text-[13px]">3</span>
            مرفقات <span className="text-[14px] text-muted font-normal">(اختياري)</span>
          </CardTitle>
          {v.attachments.length === 0 && <Caption>لا مرفقات.</Caption>}
          <ul className="m-0 p-0 list-none flex flex-col">
            {v.attachments.map((a) => (
              <li key={a.path} className="flex items-center gap-2 py-2 border-t border-line first:border-t-0">
                <Icon name="link" size={18} className="text-blue" />
                {a.url ? <a href={a.url} target="_blank" rel="noreferrer" className="flex-1 min-w-0 truncate">{a.name}</a> : <span className="flex-1 min-w-0 truncate">{a.name}</span>}
                <button
                  type="button"
                  aria-label={`حذف ${a.name}`}
                  className="w-10 h-10 rounded-[10px] inline-flex items-center justify-center text-muted hover:bg-soft cursor-pointer"
                  onClick={() =>
                    start(async () => {
                      if (!id) return;
                      const r = await removeAttachment(id, a.path);
                      if (r.ok) setV((o) => ({ ...o, attachments: o.attachments.filter((x) => x.path !== a.path) }));
                      else setError(r.error);
                    })
                  }
                >
                  <Icon name="trash" size={18} />
                </button>
              </li>
            ))}
          </ul>
          <input
            ref={fileRef}
            type="file"
            className="sr-only"
            aria-label="اختر ملفاً"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setUploading(true);
              setError(null);
              (async () => {
                const pid = dirty.current || !id ? await persist() : id;
                if (!pid) return setUploading(false);
                const fd = new FormData();
                fd.set("id", pid);
                fd.set("file", f);
                const staged = await stageLarge(fd, `proposals/${pid}`);
                const r = staged ? { ok: false as const, error: staged } : await uploadAttachment(fd);
                setUploading(false);
                if (fileRef.current) fileRef.current.value = "";
                if (r.ok) {
                  setV((o) => ({ ...o, attachments: [...o.attachments, { name: f.name, path: `pending-${Date.now()}` }] }));
                  router.refresh();
                } else setError(r.error);
              })();
            }}
          />
          <div>
            <Button variant="ghost" disabled={uploading || v.name.trim().length < 2} onClick={() => fileRef.current?.click()}>
              <Icon name="plus" size={18} />
              {uploading ? "جارٍ الرفع…" : "إرفاق ملف"}
            </Button>
          </div>
          {v.name.trim().length < 2 && <Caption>اكتب اسم المشروع أولاً ليُحفظ المقترح ثم أرفق الملفات.</Caption>}
        </Card>
      </div>

      <aside className="w-full tabs:w-[320px] flex-none flex flex-col gap-4 tabs:sticky tabs:top-3">
        <Card>
          <CardTitle className="text-[16px]!">قبل الإرسال</CardTitle>
          <ul className="m-0 p-0 list-none flex flex-col gap-2">
            {checks.map((c) => (
              <li key={c.text} className={`flex items-center gap-2 text-[14px] ${c.ok ? "text-[#0d7a63]" : "text-[#8f5a00]"}`}>
                <Icon name={c.ok ? "success" : "warning"} size={18} />
                {c.text}
              </li>
            ))}
            <li className="flex items-center gap-2 text-[14px] text-muted">
              <Icon name="info" size={18} />
              المرفقات (اختياري)
            </li>
          </ul>
        </Card>
        <Card>
          <CardTitle className="text-[16px]!">مسار الاعتماد</CardTitle>
          <Caption>يمر مقترحك بهذه الخطوات، وفي كل خطوة يمكن إعادته إليك مع ملاحظات للتعديل.</Caption>
          <ChainPath first={first} current={null} skipTop={skipTop} />
        </Card>
        <div className="flex flex-col gap-2">
          <Button
            size="lg"
            disabled={pending || !ready}
            onClick={() =>
              start(async () => {
                setError(null);
                const pid = await persist();
                if (!pid) return;
                const r = await submitProposal(pid);
                if (!r.ok) return setError(r.error);
                router.push(`/projects/proposals/${pid}`);
                router.refresh();
              })
            }
          >
            <Icon name="send" size={20} />
            {initial.status === "returned" ? "إعادة الإرسال بعد التعديل" : "إرسال المقترح للاعتماد"}
          </Button>
          <Button
            variant="ghost"
            disabled={pending || v.name.trim().length < 2}
            onClick={() => start(async () => { setError(null); await persist(); })}
          >
            {pending ? "جارٍ الحفظ…" : "حفظ كمسودة"}
          </Button>
          {saved && <span role="status" className="text-[13px] text-muted text-center">{saved}</span>}
          {id && initial.status !== "returned" && (
            <form action={deleteDraft.bind(null, id)} className="flex justify-center">
              <button type="submit" className="bg-transparent border-0 text-danger text-[14px] font-semibold cursor-pointer min-h-10">
                حذف المسودة
              </button>
            </form>
          )}
        </div>
      </aside>
    </div>
  );
}
