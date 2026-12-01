"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Select, Textarea } from "@/components/settings/form";
import { commissionProposal, decideProposal } from "@/app/(app)/projects/proposals/actions";
import type { ProposalStep } from "@/lib/proposals";

type D = "ok" | "back" | "no";
const OPTS: { k: D; label: string; icon: "check" | "back" | "close"; on: string }[] = [
  { k: "ok", label: "اعتماد", icon: "check", on: "bg-success-bg text-[#0d7a63] border-[#0d7a63]" },
  { k: "back", label: "إعادة للتعديل", icon: "back", on: "bg-warning-bg text-[#8f5a00] border-[#8f5a00]" },
  { k: "no", label: "رفض", icon: "close", on: "bg-danger-bg text-danger border-danger" },
];

/** اختيار القرار لجزء من المقترح (البطاقة أو الميزانية) مع الملاحظة */
export function PartDecision({
  label,
  value,
  onChange,
  note,
  onNote,
}: {
  label: string;
  value: D | null;
  onChange: (d: D) => void;
  note: string;
  onNote: (s: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <span className="text-[14px] font-semibold">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {OPTS.map((o) => (
          <button
            key={o.k}
            type="button"
            role="radio"
            aria-checked={value === o.k}
            onClick={() => onChange(o.k)}
            className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-full text-[14px] font-semibold border cursor-pointer ${
              value === o.k ? o.on : "bg-surface border-line-strong text-navy"
            }`}
          >
            <Icon name={o.icon} size={16} />
            {o.label}
          </button>
        ))}
      </div>
      {value && value !== "ok" && (
        <Field label="الملاحظة (مطلوبة)">
          <Textarea value={note} onChange={(e) => onNote(e.target.value)} />
        </Field>
      )}
    </div>
  );
}

export function useDecisions() {
  // لا قرار مسبق: يختار المعتمِد بعد ما يقرأ
  const [card, setCard] = useState<D | null>(null);
  const [budget, setBudget] = useState<D | null>(null);
  const [cardNote, setCardNote] = useState("");
  const [budgetNote, setBudgetNote] = useState("");
  return { card, setCard, budget, setBudget, cardNote, setCardNote, budgetNote, setBudgetNote };
}

export function FinalDecision({
  id,
  step,
  d,
}: {
  id: string;
  step: ProposalStep;
  d: ReturnType<typeof useDecisions>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const next = step === "stage_leader" ? "مدير المشاريع" : step === "project_manager" ? "الإدارة العليا" : "مدير المشاريع للتعميد";
  const rejected = d.card === "no" || d.budget === "no";
  const back = !rejected && (d.card === "back" || d.budget === "back");
  const chosen = !!d.card && !!d.budget;
  const summary = !chosen
    ? "اختر قرارك على البطاقة وعلى الميزانية أولاً."
    : rejected
    ? "رفضت جزءاً من المقترح، فسيُرفض المقترح كاملاً مع ذكر السبب."
    : back
      ? "سيعود المقترح لمن رفعه مع ملاحظاتك، ويرجع إليك بعد التعديل."
      : `اعتمدت البطاقة والميزانية، فيُرفع المقترح إلى ${next}.`;
  const label = !chosen ? "اختر قرارك أولاً" : rejected ? "رفض المقترح" : back ? "إعادة للتعديل مع الملاحظات" : `اعتماد ورفع إلى ${next}`;
  const cls = rejected ? "bg-danger! hover:bg-danger!" : back ? "bg-orange! text-navy! hover:bg-orange!" : "";
  const notesOk = (d.card === "ok" || d.cardNote.trim().length >= 3) && (d.budget === "ok" || d.budgetNote.trim().length >= 3);

  return (
    <Card>
      <CardTitle className="text-[16px]!">القرار النهائي</CardTitle>
      <Caption>{summary}</Caption>
      <FormError error={error} />
      <Button
        size="lg"
        className={cls}
        disabled={pending || !chosen || !notesOk}
        onClick={() =>
          start(async () => {
            setError(null);
            if (!d.card || !d.budget) return;
            const r = await decideProposal({ id, card: d.card, budget: d.budget, cardNote: d.cardNote, budgetNote: d.budgetNote });
            if (!r.ok) return setError(r.error);
            router.refresh();
          })
        }
      >
        <Icon name={rejected ? "close" : back ? "back" : "send"} size={20} />
        {pending ? "جارٍ الحفظ…" : label}
      </Button>
      {chosen && !notesOk && <Caption>اكتب ملاحظة لكل جزء لم تعتمده.</Caption>}
      <Caption>يصل إشعار بالقرار لمن رفع المقترح، ويُسجَّل في سجل التدقيق.</Caption>
    </Card>
  );
}

export function CommissionPanel({ id, leaders }: { id: string; leaders: { id: string; name: string }[] }) {
  const [leader, setLeader] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardTitle>
        <Icon name="flag" size={24} className="text-blue" />
        التعميد وإطلاق المشروع
      </CardTitle>
      <Caption>
        اعتمدت السلسلة المقترح كاملاً. بالتعميد يُنشأ المشروع بمتطلبات مراحله من القوالب، ويبدأ في مرحلة التخطيط، ويصل لقائد
        المشروع تكليف بأول مهمة: اختيار الفريق.
      </Caption>
      <FormError error={error} />
      <Field label="قائد المشروع" hint={leaders.length ? undefined : "لا يوجد مستخدم بدور «قائد المشروع» في هذا القسم. أضفه من الإعدادات أولاً."}>
        <Select value={leader} onChange={(e) => setLeader(e.target.value)}>
          <option value="">اختر قائد المشروع</option>
          {leaders.map((l) => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
        </Select>
      </Field>
      <Field label="ملاحظة التعميد (اختياري)">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div>
        <Button
          disabled={pending || !leader}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await commissionProposal(id, leader, note);
              if (r && !r.ok) setError(r.error);
            })
          }
        >
          <Icon name="success" size={20} />
          {pending ? "جارٍ التعميد…" : "تعميد المشروع وإطلاقه"}
        </Button>
      </div>
    </Card>
  );
}
