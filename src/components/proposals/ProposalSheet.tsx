"use client";

import type React from "react";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Caption } from "@/components/ui/Card";
import { Section, Surface } from "@/components/ui/Section";
import { PART_LABEL, total, type BudgetLine, type ProposalStep } from "@/lib/proposals";
import { FinalDecision, PartDecision, useDecisions } from "./ReviewPanel";

export type SheetData = {
  id: string;
  typeName: string;
  stageLabel: string;
  period: string;
  meetings: string;
  target: string;
  weekly: boolean;
  idea: string;
  goals: string;
  budget: BudgetLine[];
  attachments: { name: string; url?: string }[];
};

const fmt = (n: number) => new Intl.NumberFormat("ar-SA-u-nu-latn").format(n);

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[130px_minmax(0,1fr)] gap-3 py-3 border-t border-line first:border-t-0 text-[15px]">
      <span className="text-muted">{k}</span>
      <span className="whitespace-pre-line">{children}</span>
    </div>
  );
}

export function ProposalSheet({
  data,
  decideStep,
  side,
}: {
  data: SheetData;
  /** إن وُجدت: المستخدم صاحب القرار في هذه الخطوة */
  decideStep: ProposalStep | null;
  side: ReactNode;
}) {
  const d = useDecisions();
  const sum = total(data.budget);
  const toneOf = (x: string) => (x === "ok" ? "success" : x === "back" ? "warning" : "danger") as "success" | "warning" | "danger";
  const facts = [
    { label: "الميزانية التقديرية", v: `${fmt(sum)} ر.س` },
    { label: "عدد اللقاءات", v: data.meetings },
    { label: "العدد المستهدف", v: data.target },
    { label: "المدة", v: data.period },
  ];
  return (
    <div className="flex flex-col tabs:flex-row gap-6 items-start">
      <div className="flex-1 min-w-0 w-full flex flex-col gap-8">
        {/* ١. المقترح بنظرة */}
        <Section order={0} title="المقترح بنظرة" lead={`${data.typeName} · ${data.stageLabel}`}>
          <Surface className="py-4">
            <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 gap-y-4">
              {facts.map((f) => (
                <div key={f.label} className="flex flex-col-reverse gap-1 px-1 sm:border-s sm:first:border-s-0 border-line sm:ps-4 sm:first:ps-1 min-w-0">
                  <dt className="text-[13px] text-muted">{f.label}</dt>
                  <dd className={`m-0 font-display font-semibold ${f.v.length > 14 ? "text-[15px] leading-6 pt-1" : "text-[20px] leading-8"}`}>{f.v}</dd>
                </div>
              ))}
            </dl>
          </Surface>
        </Section>

        {/* ٢. المطلوب منك */}
        {decideStep && (
          <div className="motion-rise rounded-[16px] bg-surface shadow-[var(--shadow-card)] p-5 flex items-start gap-4 border-s-4 border-orange" style={{ "--i": 1 } as React.CSSProperties}>
            <span className="w-12 h-12 rounded-[14px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
              <Icon name="idea" size={24} />
            </span>
            <span className="flex flex-col gap-1">
              <span className="font-display font-semibold text-[20px] leading-8">قرارك مطلوب</span>
              <span className="text-[15px] text-muted">اقرأ البطاقة والميزانية، واختر قرارك على كل جزء تحتها، ثم أرسل القرار النهائي.</span>
            </span>
          </div>
        )}

        {/* ٣. التفاصيل */}
        <Section
          order={2}
          title="بطاقة المشروع"
          action={decideStep ? <Badge tone={toneOf(d.card)}>{PART_LABEL[d.card]}</Badge> : undefined}
        >
          <Surface className="flex flex-col pb-4">
            <Row k="نوع المشروع">{data.typeName}</Row>
            <Row k="المرحلة">{data.stageLabel}</Row>
            <Row k="المدة">{data.period}</Row>
            <Row k="عدد اللقاءات">{data.meetings}</Row>
            <Row k="العدد المستهدف">{data.target}</Row>
            <Row k="تكليفات أسبوعية">{data.weekly ? "مفعّلة" : "بدون"}</Row>
            <Row k="فكرة المشروع">{data.idea}</Row>
            <Row k="الأهداف">{data.goals}</Row>
            {decideStep && (
              <PartDecision label="قرارك على البطاقة" value={d.card} onChange={d.setCard} note={d.cardNote} onNote={d.setCardNote} />
            )}
          </Surface>
        </Section>

        <Section
          order={3}
          title="الميزانية التقديرية"
          action={decideStep ? <Badge tone={toneOf(d.budget)}>{PART_LABEL[d.budget]}</Badge> : undefined}
        >
          <Surface className="flex flex-col gap-3 py-4">
            <div className="border border-line rounded-[12px] overflow-x-auto">
              <table className="w-full border-collapse text-[14px]">
                <thead>
                  <tr className="bg-surface-2 text-muted">
                    <th className="text-start font-semibold px-3 py-2.5">البند</th>
                    <th className="text-start font-semibold px-3 py-2.5">ملاحظة المقترِح</th>
                    <th className="text-end font-semibold px-3 py-2.5">المبلغ</th>
                  </tr>
                </thead>
                <tbody>
                  {data.budget
                    .filter((l) => l.amount > 0 || l.note)
                    .map((l) => (
                      <tr key={l.name} className="border-t border-line">
                        <td className="px-3 py-2.5 font-semibold whitespace-nowrap">{l.name}</td>
                        <td className="px-3 py-2.5 text-muted min-w-[140px]">{l.note || "—"}</td>
                        <td className="px-3 py-2.5 text-end whitespace-nowrap">{fmt(l.amount)} ر.س</td>
                      </tr>
                    ))}
                  <tr className="border-t border-line bg-navy text-white">
                    <td className="px-3 py-2.5 font-semibold" colSpan={2}>الإجمالي التقديري</td>
                    <td className="px-3 py-2.5 text-end font-semibold whitespace-nowrap">{fmt(sum)} ر.س</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {decideStep && (
              <PartDecision label="قرارك على الميزانية" value={d.budget} onChange={d.setBudget} note={d.budgetNote} onNote={d.setBudgetNote} />
            )}
          </Surface>
        </Section>

        {data.attachments.length > 0 && (
          <Section order={4} title="المرفقات">
            <Surface>
              <ul className="m-0 p-0 list-none flex flex-col">
                {data.attachments.map((a) => (
                  <li key={a.name} className="flex items-center gap-2 min-h-12 border-t border-line first:border-t-0">
                    <Icon name="link" size={18} className="text-blue" />
                    {a.url ? (
                      <a href={a.url} target="_blank" rel="noreferrer">{a.name}</a>
                    ) : (
                      <span>{a.name}</span>
                    )}
                  </li>
                ))}
              </ul>
            </Surface>
          </Section>
        )}
        {!decideStep && <Caption className="px-1">هذا عرض للقراءة. القرار لصاحب الخطوة الحالية في السلسلة.</Caption>}
      </div>
      <aside className="w-full tabs:w-[340px] flex-none flex flex-col gap-4">
        {side}
        {decideStep && <FinalDecision id={data.id} step={decideStep} d={d} />}
      </aside>
    </div>
  );
}
