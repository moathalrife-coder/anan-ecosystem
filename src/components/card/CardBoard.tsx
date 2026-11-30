"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Section, Surface } from "@/components/ui/Section";
import { formatDate, formatSAR } from "@/lib/format";
import { STEP_LABEL, type ProposalStep } from "@/lib/proposals";
import type { IconName } from "@/lib/roles";
import type { AutoDoc, Doc, ElKey, MarketingFile } from "@/lib/marketing";
import type { Org } from "@/lib/data/card";
import { MarketingSection } from "./MarketingSection";
import { DocumentsSection } from "./DocumentsSection";
import { CardChangeBar, PendingCardNote, type CardChangeProps } from "@/components/changes/CardChange";

export type CardFacts = {
  name: string;
  type: string;
  stage: string;
  leader: string | null;
  stageLeader: string | null;
  startsOn: string | null;
  endsOn: string | null;
  meetings: number | null;
  place: string | null;
  target: number | null;
  weekly: boolean;
  idea: string | null;
  goals: string[];
  budget: { total: number; lines: number } | null;
  author: { name: string | null; at: string } | null;
  approvals: { who: string | null; step: string; at: string }[];
  proposalId: string | null;
};

export type MeetingLite = { date: string; start: number; end: number };
export type Person = { id: string; name: string; role: string };

type Sec = "card" | "mkt" | "files";
const SECS: [Sec, string, IconName][] = [["card", "البطاقة", "id-card"], ["mkt", "الملف التسويقي", "megaphone"], ["files", "المستندات", "archive"]];

export function CardBoard(props: {
  projectId: string;
  initial: Sec;
  facts: CardFacts;
  editable: boolean;
  mk: { file: MarketingFile; missing: ElKey[]; trip: boolean; photos: Record<string, string>; org: Org };
  required: string[];
  people: Person[];
  meetings: MeetingLite[];
  segTitles: string[];
  docs: Doc[];
  autoDocs: AutoDoc[];
  canUpload: boolean;
  leadersLevel: boolean;
  canEditAll: boolean;
  userId: string;
  today: string;
  orgEditable: boolean;
  change: CardChangeProps;
}) {
  const [sec, setSec] = useState<Sec>(props.initial);
  const pick = (s: Sec) => {
    setSec(s);
    const u = new URL(window.location.href);
    if (s === "card") u.searchParams.delete("sec"); else u.searchParams.set("sec", s);
    window.history.replaceState(null, "", u);
  };
  const count = (s: Sec) => (s === "files" ? props.docs.filter((d) => !d.superseded).length + props.autoDocs.length : null);

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-3 sm:flex gap-1 p-1 rounded-[14px] bg-page sm:self-start no-print" role="tablist">
        {SECS.map(([k, l, ic]) => (
          <button key={k} type="button" role="tab" aria-selected={sec === k} onClick={() => pick(k)}
            className={`inline-flex items-center justify-center gap-2 min-h-10 px-2 sm:px-3.5 rounded-[10px] text-[14px] whitespace-nowrap cursor-pointer ${sec === k ? "bg-surface text-navy font-semibold shadow-[0_1px_2px_rgba(15,26,44,.08)]" : "bg-transparent text-muted"}`}>
            <Icon name={ic} size={18} className={`hidden sm:inline ${sec === k ? "text-blue" : ""}`} />
            {l}
            {count(k) ? <span className="hidden sm:inline text-[12px] text-muted">{count(k)}</span> : null}
          </button>
        ))}
      </div>

      {sec === "card" && <CardSection f={props.facts} change={props.change} />}
      {sec === "mkt" && (
        <MarketingSection projectId={props.projectId} facts={props.facts} editable={props.editable} {...props.mk}
          required={props.required} people={props.people} meetings={props.meetings} segTitles={props.segTitles} orgEditable={props.orgEditable} />
      )}
      {sec === "files" && (
        <DocumentsSection projectId={props.projectId} docs={props.docs} autoDocs={props.autoDocs} canUpload={props.canUpload}
          leadersLevel={props.leadersLevel} canEditAll={props.canEditAll} userId={props.userId} today={props.today} />
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_minmax(0,1fr)] sm:grid-cols-[150px_minmax(0,1fr)] gap-3 py-3 border-t border-line first:border-t-0 text-[15px]">
      <span className="text-muted">{k}</span>
      <span className="break-words whitespace-pre-line">{v}</span>
    </div>
  );
}

function CardSection({ f, change }: { f: CardFacts; change: CardChangeProps }) {
  const period = f.startsOn && f.endsOn ? `من ${formatDate(f.startsOn)} إلى ${formatDate(f.endsOn)}` : f.startsOn ? `يبدأ ${formatDate(f.startsOn)}` : "لم تُحدد";
  const blocks: { title: string; icon: IconName; rows: [string, React.ReactNode][] }[] = [
    { title: "الأساسيات", icon: "id-card", rows: [
      ["اسم المشروع", f.name], ["النوع", f.type + (f.weekly ? " · تكليفات أسبوعية" : "")], ["المرحلة", f.stage],
      ["قائد المشروع", f.leader ?? "لم يُحدد"], ...(f.stageLeader ? [["قائد المرحلة", f.stageLeader] as [string, string]] : []),
    ] },
    { title: "الزمان والمكان", icon: "calendar", rows: [
      ["المدة", period], ["اللقاءات", f.meetings ? `${f.meetings} لقاءات` : "لم تُحدد"], ["المكان", f.place ?? "يُحدد في الجدول"],
    ] },
    { title: "المستهدفون", icon: "users", rows: [["العدد المستهدف", f.target ? `${f.target} مشاركاً` : "لم يُحدد"]] },
    ...(f.idea ? [{ title: "الفكرة", icon: "idea" as IconName, rows: [["فكرة المشروع", f.idea] as [string, string]] }] : []),
    { title: "الأهداف", icon: "flag", rows: f.goals.length ? f.goals.map((g, i) => [`الهدف ${i + 1}`, g] as [string, string]) : [["الأهداف", "لم تُكتب في المقترح"]] },
    ...(f.budget ? [{ title: "الميزانية التقديرية", icon: "coins" as IconName, rows: [
      ["الإجمالي", formatSAR(f.budget.total)], ["البنود", `${f.budget.lines} بنداً`],
    ] as [string, string][] }] : []),
    { title: "الاعتماد", icon: "check", rows: [
      ...(f.author ? [["اقترحه", `${f.author.name ?? "غير معروف"} · ${formatDate(f.author.at)}`] as [string, string]] : []),
      ...(f.approvals.length
        ? f.approvals.map((a) => [STEP_LABEL[a.step as ProposalStep] ?? a.step, `${a.who ?? "اعتمد"} · ${formatDate(a.at)}`] as [string, string])
        : [["الاعتماد", "لا يظهر لك سجل الاعتماد"] as [string, string]]),
    ] },
  ];
  return (
    <Section order={0} title="بطاقة المشروع"
      lead={change.versions.length > 1 ? "البطاقة بآخر تعديل معتمد. أي تعديل يكون بطلب يُعتمد ويُحفظ نسخة." : "البطاقة كما اعتُمدت في المقترح. أي تعديل يكون بطلب يُعتمد ويُحفظ نسخة."}
      action={<CardChangeBar {...change} />}>
      {change.pending && <PendingCardNote projectId={change.projectId} pending={change.pending} />}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {blocks.map((b) => (
          <Surface key={b.title} className="py-4">
            <h3 className="m-0 mb-1 flex items-center gap-2 font-display text-[16px] font-semibold text-navy">
              <Icon name={b.icon} size={20} className="text-blue" />{b.title}
            </h3>
            {b.rows.map(([k, v]) => <Row key={k} k={k} v={v} />)}
          </Surface>
        ))}
      </div>
      <p className="m-0 px-1 text-[14px] text-muted flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={`/projects/${change.projectId}/changes`} className="inline-flex items-center gap-1 min-h-10 font-semibold">سجل التغييرات<Icon name="forward" size={16} /></Link>
        {f.proposalId && <Link href={`/projects/proposals/${f.proposalId}`} className="inline-flex items-center gap-1 min-h-10 font-semibold">المقترح الأصلي<Icon name="forward" size={16} /></Link>}
      </p>
    </Section>
  );
}
