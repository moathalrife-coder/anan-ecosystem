"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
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
    <div className="grid grid-cols-[130px_minmax(0,1fr)] gap-3 py-2 border-t border-line first:border-t-0 text-[14.5px]">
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
  return (
    <div className="flex flex-col tabs:flex-row gap-4 items-start">
      <div className="flex-1 min-w-0 w-full flex flex-col gap-4">
        <Card>
          <div className="flex flex-wrap justify-between items-center gap-2">
            <CardTitle>
              <Icon name="id-card" size={24} className="text-blue" />
              بطاقة المشروع
            </CardTitle>
            {decideStep && <Badge tone={toneOf(d.card)}>{PART_LABEL[d.card]}</Badge>}
          </div>
          <div className="flex flex-col">
            <Row k="نوع المشروع">{data.typeName}</Row>
            <Row k="المرحلة">{data.stageLabel}</Row>
            <Row k="المدة">{data.period}</Row>
            <Row k="عدد اللقاءات">{data.meetings}</Row>
            <Row k="العدد المستهدف">{data.target}</Row>
            <Row k="تكليفات أسبوعية">{data.weekly ? "مفعّلة" : "بدون"}</Row>
            <Row k="فكرة المشروع">{data.idea}</Row>
            <Row k="الأهداف">{data.goals}</Row>
          </div>
          {decideStep && (
            <PartDecision label="قرارك على البطاقة" value={d.card} onChange={d.setCard} note={d.cardNote} onNote={d.setCardNote} />
          )}
        </Card>

        <Card>
          <div className="flex flex-wrap justify-between items-center gap-2">
            <CardTitle>
              <Icon name="coins" size={24} className="text-blue" />
              الميزانية التقديرية
            </CardTitle>
            {decideStep && <Badge tone={toneOf(d.budget)}>{PART_LABEL[d.budget]}</Badge>}
          </div>
          <div className="border border-line rounded-[12px] overflow-x-auto">
            <table className="w-full border-collapse text-[14px]">
              <thead>
                <tr className="bg-[#e8eef8] text-muted">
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
        </Card>

        {data.attachments.length > 0 && (
          <Card>
            <CardTitle className="text-[16px]!">المرفقات</CardTitle>
            <ul className="m-0 p-0 list-none flex flex-col gap-1">
              {data.attachments.map((a) => (
                <li key={a.name} className="flex items-center gap-2 min-h-10">
                  <Icon name="link" size={18} className="text-blue" />
                  {a.url ? (
                    <a href={a.url} target="_blank" rel="noreferrer">{a.name}</a>
                  ) : (
                    <span>{a.name}</span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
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
