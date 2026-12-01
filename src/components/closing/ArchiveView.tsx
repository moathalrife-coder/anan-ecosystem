"use client";

import { arCount } from "@/lib/marketing";
import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Pill } from "@/components/ui/Pill";
import { PHASE_NAMES, type IconName } from "@/lib/roles";
import { formatDate, formatSAR } from "@/lib/format";
import { pct, REPORT_STATUS, type TimelineCat, type TimelineRow } from "@/lib/closing";
import type { ClosingData } from "@/lib/data/closing";

export type ArchiveProps = {
  type: string | null;
  stage: string;
  leader: string | null;
  startsOn: string | null;
  endsOn: string | null;
  finance: boolean;
  firstCommittee: string | null;
  timeline: TimelineRow[];
};

const CATS: { key: TimelineCat | "all"; label: string }[] = [
  { key: "all", label: "الكل" },
  { key: "approvals", label: "اعتمادات" },
  { key: "finance", label: "مالية" },
  { key: "team", label: "فريق" },
  { key: "changes", label: "تغييرات" },
  { key: "meetings", label: "لقاءات" },
];

const ICON: Record<string, IconName> = {
  commission: "check", phase: "forward", evaluation: "star", report: "chart", close: "archive", reopen: "edit",
  team: "users", team_meeting: "chat", change: "clock", meeting: "calendar", custody: "wallet", move: "coins", settle: "check",
};

function text(r: TimelineRow): string {
  switch (r.code) {
    case "commission": return "اعتُمد المقترح وصار مشروعاً";
    case "phase": return `انتقل المشروع إلى «${PHASE_NAMES[(r.n ?? 1) - 1] ?? ""}»`;
    case "evaluation": return "اكتمل التقييم الختامي";
    case "report": return "اعتُمد التقرير الختامي";
    case "close": return "أُغلق المشروع";
    case "reopen": return `أُعيد فتح المشروع${r.label ? `: ${r.label}` : ""}`;
    case "team": return `اعتُمد الفريق${r.n ? ` (${r.n} مشرفاً)` : ""}`;
    case "team_meeting": return `اجتماع «${r.label ?? ""}»${r.n ? ` · ${arCount(r.n, ["قرار واحد", "قراران", "قرارات", "قراراً"])}` : ""}`;
    case "change": return `تغيير: ${r.label ?? ""}`;
    case "meeting": return `نُفّذ اللقاء ${r.n ?? ""}${r.amount !== null ? ` · حضور ${r.amount}%` : ""}`;
    case "custody": return `عهدة ${formatSAR(r.amount ?? 0)}${r.label ? ` · ${r.label}` : ""}`;
    case "move": return `مناقلة ${formatSAR(r.amount ?? 0)}${r.label ? ` · ${r.label}` : ""}`;
    case "settle": return `سُوّيت عهدة${r.amount ? ` · أُرجع ${formatSAR(r.amount)}` : ""}`;
    default: return r.label ?? "";
  }
}

export function ArchiveView({ projectId, data, a }: { projectId: string; data: ClosingData; a: ArchiveProps }) {
  const [view, setView] = useState<"data" | "log">("data");
  const [cat, setCat] = useState<TimelineCat | "all">("all");
  const st = data.stats;
  const base = `/projects/${projectId}`;
  const spent = st ? pct(st.spent, st.planned) : null;
  const rep = data.report?.status ?? "draft";

  const cards: { title: string; icon: IconName; lines: string[]; href: string }[] = [
    {
      title: "بطاقة المشروع", icon: "id-card", href: `${base}/card`,
      lines: [[a.type, a.stage].filter(Boolean).join(" · "),
        a.startsOn ? `من ${formatDate(a.startsOn)}${a.endsOn ? ` إلى ${formatDate(a.endsOn)}` : ""}` : "بلا تواريخ"],
    },
    {
      title: "الفريق واللجان", icon: "users", href: `${base}/team`,
      lines: [st ? `${arCount(st.team, ["مشرف واحد", "مشرفان", "مشرفين", "مشرفاً"])} في ${arCount(st.committees, ["لجنة واحدة", "لجنتين", "لجان", "لجنة"])}` : "—", `قائد المشروع: ${a.leader ?? "لم يُحدد"}`],
    },
    ...(a.firstCommittee ? [{
      title: "خطط اللجان", icon: "book" as IconName, href: `${base}/committees/${a.firstCommittee}`,
      lines: [st ? `اللجان المفعّلة: ${st.committees}` : "—", "الخطط والاحتياجات والتصاميم"],
    }] : []),
    ...(a.finance ? [{
      title: "الميزانية", icon: "coins" as IconName, href: `${base}/budget`,
      lines: st ? [`المعتمد ${formatSAR(st.planned)}`, `المصروف ${formatSAR(st.spent)}${spent !== null ? ` (${spent}%)` : ""}`] : ["—"],
    }] : []),
    {
      title: "المشاركون", icon: "user", href: `${base}/participants`,
      lines: st ? [`${arCount(st.participants, ["مشارك واحد", "مشاركان", "مشاركين", "مشاركاً"])}${st.target ? ` من ${st.target}` : ""}`, st.attendance !== null ? `الحضور ${st.attendance}%` : "لا حضور مسجل"] : ["—"],
    },
    {
      title: "اللقاءات", icon: "calendar", href: `${base}/schedule`,
      lines: st ? [`المنفذ: ${st.held} من ${st.meetings}`] : ["—"],
    },
    {
      title: "الاجتماعات والقرارات", icon: "chat", href: `${base}/meetings`,
      lines: st ? [`القرارات: ${st.decisions}`, `التوصيات: ${st.recommendations.length}`] : ["—"],
    },
    { title: "الإعلامية", icon: "camera", href: `${base}/media`, lines: st ? [`المواد: ${st.media}`] : ["—"] },
    { title: "سجل التغييرات", icon: "clock", href: `${base}/changes`, lines: st ? [`التغييرات المعتمدة أو المسجلة: ${st.changes}`] : ["—"] },
    { title: "التقرير الختامي", icon: "chart", href: `${base}/closing?s=report`, lines: [REPORT_STATUS[rep].label] },
  ];

  const cats = CATS.filter((c) => c.key !== "finance" || a.finance);
  const rows = a.timeline.filter((r) => cat === "all" || r.cat === cat);

  return (
    <>
      <div className="rounded-[12px] bg-blue-tint p-3 text-[14px] flex gap-2">
        <Icon name="info" size={18} className="flex-none mt-0.5 text-blue" />
        للقراءة فقط. يتحدّث تلقائياً من أقسام المشروع: أولاً بيانات المشروع، ثم كل ما حدث فيه.
      </div>
      <div className="flex flex-wrap gap-2">
        <Pill on={view === "data"} onClick={() => setView("data")}>بيانات المشروع</Pill>
        <Pill on={view === "log"} onClick={() => setView("log")}>سجل الأحداث</Pill>
      </div>

      {view === "data" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {cards.map((c) => (
            <Link key={c.title} href={c.href}
              className="motion-lift no-underline text-navy hover:text-navy rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-1.5">
              <span className="flex items-center gap-2 font-semibold text-[15px]">
                <Icon name={c.icon} size={18} className="text-blue" />
                {c.title}
              </span>
              {c.lines.map((l) => <span key={l} className="text-[14px] text-muted">{l}</span>)}
              <span className="text-[13px] text-blue font-semibold inline-flex items-center gap-1 mt-1">
                فتح الصفحة
                <Icon name="forward" size={14} />
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {cats.map((c) => (
              <Pill key={c.key} on={cat === c.key} onClick={() => setCat(c.key)}>{c.label}</Pill>
            ))}
          </div>
          {rows.length === 0 ? (
            <p className="m-0 text-[14px] text-muted">لا أحداث بعد.</p>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {rows.map((r, i) => (
                <li key={i} className="border-t border-line first:border-t-0 py-3 flex items-start gap-3">
                  <span className="w-9 h-9 rounded-[10px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
                    <Icon name={ICON[r.code] ?? "clock"} size={18} />
                  </span>
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="text-[15px] break-words">{text(r)}</span>
                    <span className="text-[13px] text-muted">{CATS.find((c) => c.key === r.cat)?.label} · {formatDate(r.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
