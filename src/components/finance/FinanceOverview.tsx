"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Pill } from "@/components/ui/Pill";
import { MoreList, Section, Surface } from "@/components/ui/Section";
import { formatSAR } from "@/lib/format";
import type { IconName } from "@/lib/roles";

export type FinanceProjectView = {
  id: string; name: string; stage: string; stageName: string; final: boolean;
  planned: number; spent: number; held: number; remaining: number; custody: number; waiting: number;
};
export type ReportLink = { kind: string; name: string; icon: IconName; desc: string };

/** المشاريع في المالية: لكل مشروع المعتمد والمصروف والمتبقي، مع فلتر المرحلة */
export function FinanceProjects({ projects, order }: { projects: FinanceProjectView[]; order: number }) {
  const stages = [...new Map(projects.map((p) => [p.stage, p.stageName])).entries()];
  const [stage, setStage] = useState<string | null>(null);
  const list = projects.filter((p) => !stage || p.stage === stage);
  // الأحوج للنظر أولاً: المتجاوز، ثم ما ينتظر قراراً، ثم الأعلى صرفاً
  const sorted = [...list].sort((a, b) =>
    Number(b.remaining < 0) - Number(a.remaining < 0) || b.waiting - a.waiting || ratio(b) - ratio(a));
  const over = list.filter((p) => p.remaining < 0).length;
  const head = sorted.slice(0, 5);
  return (
    <Section order={order} title="المشاريع"
      lead={projects.length ? (over ? `${over} ${over === 1 ? "مشروع تجاوز" : "مشاريع تجاوزت"} ميزانيته.` : "كل المشاريع ضمن ميزانياتها.") : "حين يبدأ مشروع ميزانيته يظهر هنا."}>
      {projects.length > 0 && (
        <>
          {stages.length > 1 && (
            <div className="flex flex-wrap gap-2">
              <Pill on={!stage} onClick={() => setStage(null)}>كل المراحل</Pill>
              {stages.map(([k, n]) => <Pill key={k} on={stage === k} onClick={() => setStage(k)}>{n}</Pill>)}
            </div>
          )}
          <Surface>
            <ul className="m-0 p-0 list-none flex flex-col">
              {head.map((p) => <ProjectRow key={p.id} p={p} />)}
            </ul>
            <MoreList count={sorted.length - head.length}>
              <ul className="m-0 p-0 list-none flex flex-col">
                {sorted.slice(5).map((p) => <ProjectRow key={p.id} p={p} />)}
              </ul>
            </MoreList>
          </Surface>
        </>
      )}
    </Section>
  );
}

const ratio = (p: FinanceProjectView) => (p.planned > 0 ? (p.spent + p.held) / p.planned : 0);

function ProjectRow({ p }: { p: FinanceProjectView }) {
  const pct = Math.min(100, Math.round(ratio(p) * 100));
  const spentPct = p.planned > 0 ? Math.min(100, Math.round((p.spent / p.planned) * 100)) : 0;
  const over = p.remaining < 0;
  return (
    <li className="border-t border-line first:border-t-0 flex flex-col">
      <Link href={`/projects/${p.id}/budget`} className="no-underline text-navy flex flex-col gap-2 py-3 -mx-3 px-3 rounded-[12px] transition-colors hover:bg-soft">
        <span className="flex items-start gap-3">
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="text-[15px] font-semibold break-words">{p.name}</span>
            <span className="text-[13px] text-muted">
              {[p.stageName, p.final ? null : "ميزانية مسودة", p.custody > 0 ? `عهد مفتوحة ${formatSAR(p.custody)}` : null].filter(Boolean).join(" · ")}
            </span>
          </span>
          <span className="flex flex-col items-end gap-1 flex-none">
            <span className={`text-[15px] font-semibold whitespace-nowrap ${over ? "text-accent-text" : ""}`}>{formatSAR(Math.abs(p.remaining))}</span>
            <span className="text-[13px] text-muted">{over ? "تجاوز" : "متبقٍ"}</span>
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="basis-full sm:basis-auto sm:flex-1 h-2 rounded-full bg-page overflow-hidden flex" aria-hidden>
            <span className={over ? "bg-orange" : "bg-blue"} style={{ width: `${spentPct}%` }} />
            <span className="bg-[#b8c7e6]" style={{ width: `${Math.max(0, pct - spentPct)}%` }} />
          </span>
          <span className="flex-1 sm:flex-none text-[13px] text-muted whitespace-nowrap">
            صُرف {formatSAR(p.spent)} من {formatSAR(p.planned)}
          </span>
          {p.waiting > 0 && <Badge tone="warning">{p.waiting} بانتظار</Badge>}
        </span>
      </Link>
    </li>
  );
}

/** التقارير: كل بطاقة تفتح التقرير بصفحته، ومنها الطباعة PDF وملف إكسل */
export function FinanceReports({ reports, order }: { reports: ReportLink[]; order: number }) {
  return (
    <Section order={order} title="التقارير" lead="كل تقرير يُطبع PDF بهوية عنان أو يُنزَّل ملف إكسل.">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {reports.map((r) => (
          <Link key={r.kind} href={`/finance/reports/${r.kind}`}
            className="print-flat no-underline text-navy bg-surface rounded-[16px] shadow-[var(--shadow-card)] p-4 flex items-start gap-3 min-h-[76px] transition-colors hover:bg-soft">
            <span className="w-10 h-10 rounded-[12px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
              <Icon name={r.icon} size={20} />
            </span>
            <span className="flex-1 min-w-0 flex flex-col gap-0.5">
              <span className="text-[15px] font-semibold">{r.name}</span>
              <span className="text-[13px] text-muted">{r.desc}</span>
            </span>
            <Icon name="forward" size={18} className="text-muted self-center" />
          </Link>
        ))}
      </div>
    </Section>
  );
}
