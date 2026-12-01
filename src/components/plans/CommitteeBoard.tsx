"use client";

import { arCount } from "@/lib/marketing";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Select, Textarea } from "@/components/settings/form";
import { COMMITTEES, type Committee } from "@/lib/team";
import { formatDate, formatSAR } from "@/lib/format";
import { dayName, durTxt } from "@/lib/schedule";
import { taskState } from "@/lib/team";
import {
  PLAN_PARTS, PLAN_STATUS_LABEL, PLAN_STATUS_TONE, fieldText, missingCore, withRules,
  type PartDef, type PlanItem, type PlanStatus,
} from "@/lib/plans";
import { COMMITTEE_LABEL } from "@/lib/team";
import { PlanItemDialog } from "@/components/plans/PlanItemDialog";
import { MeetingPlanner } from "@/components/plans/MeetingPlanner";
import { CopyMeetingDialog, CopyPastDialog } from "@/components/plans/CopyDialogs";
import { LibraryCard } from "@/components/plans/LibraryCard";
import { MediaRecsDialog, SiteCheckDialog, siteCheckSummary } from "@/components/plans/SiteTools";
import { LIBS, LIB_OF, type LibEntry } from "@/lib/libraries";
import type { getCommitteePlan } from "@/lib/data/plans";
import { NeedsBoard } from "@/components/needs/NeedsBoard";
import { DesignsBoard } from "@/components/needs/DesignsBoard";
import type { Design, Need, StockItem } from "@/lib/needs";
import type { Quiz } from "@/lib/quiz";
import { QuizDialog, quizSummary } from "@/components/quiz/QuizDialog";
import {
  addMediaRecs, addSiteTemplate, archiveLibraryEntry, copyPlanItems, decidePart, deletePlanItem, generateMediaTasks,
  rateLibraryEntry, removeSiteTemplate, saveLibraryEntry, saveMeetingPlan, savePlanItem, saveSiteChecks, submitParts,
} from "@/app/(app)/projects/[id]/committees/[committee]/actions";

type Data = Awaited<ReturnType<typeof getCommitteePlan>>;
type Sec = "plan" | "tasks" | "needs" | "designs" | "budget" | "report";

const SECS: { key: Sec; label: string; icon: "flag" | "checklist" | "package" | "image" | "coins" | "pdf" }[] = [
  { key: "plan", label: "الخطة", icon: "flag" },
  { key: "tasks", label: "المهام", icon: "checklist" },
  { key: "needs", label: "الاحتياجات", icon: "package" },
  { key: "designs", label: "التصاميم", icon: "image" },
  { key: "budget", label: "الميزانية", icon: "coins" },
  { key: "report", label: "التقرير", icon: "pdf" },
];

const LATER: Record<"budget" | "report", string> = {
  budget: "ميزانية اللجنة والفواتير تأتي مع المرحلة المالية.",
  report: "تقرير اللجنة يُبنى تلقائياً بعد كل لقاء من الخطة وما نُفّذ فعلاً، ويأتي مع مرحلة الإغلاق.",
};

export function CommitteeBoard({
  projectId, committee, active, data, canWrite, canSubmit, canDecide, userId, canEditTemplates, needs, stock, designs, initialSec, openDesign, quizzes = [],
}: {
  projectId: string;
  committee: Committee;
  active: Committee[];
  data: Data;
  canWrite: boolean;
  canSubmit: boolean;
  canDecide: boolean;
  userId: string;
  canEditTemplates: boolean;
  needs: Need[];
  stock: StockItem[];
  designs: Design[];
  initialSec?: Sec;
  openDesign?: string;
  /** الأسئلة القبلية والبعدية لجلسات اللجنة */
  quizzes?: Quiz[];
}) {
  const router = useRouter();
  const def = COMMITTEES.find((c) => c.key === committee)!;
  const parts = withRules(committee, PLAN_PARTS[committee], data.rules);
  const [sec, setSec] = useState<Sec>(initialSec ?? "plan");
  const [itemDlg, setItemDlg] = useState<{ part: PartDef; item: PlanItem | null } | null>(null);
  const [planner, setPlanner] = useState<PartDef | null>(null);
  const [plannerPage, setPlannerPage] = useState<number | null>(null);
  const [submitDlg, setSubmitDlg] = useState(false);
  const [returnDlg, setReturnDlg] = useState<PartDef | null>(null);
  const [copyDlg, setCopyDlg] = useState<{ part: PartDef; kind: "past" | "meeting" } | null>(null);
  const [mf, setMf] = useState<string>(""); // تصفية بحسب اللقاء
  const [siteDlg, setSiteDlg] = useState<PlanItem | null>(null);
  const [quizDlg, setQuizDlg] = useState<PlanItem | null>(null);
  const [recsDlg, setRecsDlg] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<{ part: PartDef; title: string; data: PlanItem["data"] } | null>(null);
  const lib = LIB_OF[committee];
  const meetingOpts = data.meetings.map((m, k) => ({ id: m.id, label: `اللقاء ${k + 1} · ${dayName(m.meeting_date)} ${formatDate(m.meeting_date)}` }));
  const sources = { goals: data.goals, committees: active.filter((c) => c !== committee).map((c) => COMMITTEE_LABEL[c]) };
  const expected = data.attendance.participants + data.attendance.team;
  const hasMeetingParts = parts.some((p) => p.meeting) && data.meetings.length > 1;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const statusOf = (p: string): PlanStatus => data.parts.find((x) => x.part === p)?.status ?? "draft";
  const noteOf = (p: string) => data.parts.find((x) => x.part === p)?.note ?? null;
  const itemsOf = (p: string) => data.items.filter((i) => i.part === p);
  const approved = parts.filter((p) => statusOf(p.key) === "approved").length;
  const pct = Math.round((approved / parts.length) * 100);
  /** بنود الجزء التي ينقصها حقل أساسي */
  const incompleteOf = (p: PartDef) => itemsOf(p.key).filter((i) => missingCore(p, i).length > 0);
  const openParts = parts.filter((p) => ["draft", "returned"].includes(statusOf(p.key)) && itemsOf(p.key).length > 0);
  const submittable = openParts.filter((p) => incompleteOf(p).length === 0);
  const blocked = openParts.filter((p) => incompleteOf(p).length > 0);
  const head = data.members.find((m) => m.is_head);
  const others = data.members.filter((m) => !m.is_head);
  const nOf = (id: string | null) => (id ? data.meetings.findIndex((m) => m.id === id) + 1 : 0);
  const meetingLabel = (id: string | null) => {
    const m = data.meetings.find((x) => x.id === id);
    return m ? `اللقاء ${nOf(id)} · ${dayName(m.meeting_date)} ${formatDate(m.meeting_date)}` : null;
  };
  const overall: PlanStatus =
    approved === parts.length ? "approved"
      : parts.some((p) => statusOf(p.key) === "returned") ? "returned"
        : parts.some((p) => statusOf(p.key) === "submitted") ? "submitted" : "draft";

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });

  const segRows = data.segments.map((s) => ({
    ...s,
    where: s.meeting_id ? `اللقاء ${nOf(s.meeting_id)}` : "القالب العام",
  }));

  return (
    <>
      <div className="rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/projects/${projectId}/team`} aria-label="رجوع إلى الفريق واللجان"
            className="w-10 h-10 rounded-[12px] inline-flex items-center justify-center text-navy hover:bg-page">
            <Icon name="back" size={22} />
          </Link>
          <span className="w-10 h-10 rounded-[12px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
            <Icon name={def.icon} size={22} />
          </span>
          <div className="flex-1 min-w-[180px] flex flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-display font-semibold text-[18px]">{def.label}</span>
              <Badge tone={PLAN_STATUS_TONE[overall]}>{overall === "approved" ? "الخطة معتمدة" : PLAN_STATUS_LABEL[overall]}</Badge>
            </span>
            <span className="text-[13px] text-muted">
              المسؤول: {head?.profile?.full_name ?? "لم يُعيَّن"}
              {others.length ? ` · الأعضاء: ${others.map((m) => m.profile?.full_name).filter(Boolean).join("، ")}` : ""}
            </span>
          </div>
          <Select aria-label="اللجان" value={committee} onChange={(e) => router.push(`/projects/${projectId}/committees/${e.target.value}`)} className="w-auto! min-w-[180px]">
            {COMMITTEES.filter((c) => active.includes(c.key) || c.key === committee).map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="flex justify-between text-[13px]">
            <span className="text-muted">اكتمال الخطة (الأجزاء المعتمدة)</span>
            <b>{pct}%</b>
          </span>
          <span className="h-2 rounded-full bg-surface-2 overflow-hidden" aria-hidden>
            <span className="block h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
          </span>
        </div>
      </div>

      {!active.includes(committee) && (
        <div className="rounded-[20px] bg-warning-bg text-[#8f5a00] p-4 flex gap-3 text-[14px]">
          <Icon name="warning" size={22} />
          هذه اللجنة غير مفعّلة في المشروع، ولا تدخل في اكتمال الخطط.
        </div>
      )}

      <FormError error={error} />
      {notice && (
        <div role="status" className="rounded-[12px] bg-success-bg text-[#0d7a63] p-3 text-[14px] flex items-center gap-2">
          <Icon name="success" size={18} />
          <span className="flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="إغلاق" className="w-10 h-10 inline-flex items-center justify-center cursor-pointer"><Icon name="close" size={16} /></button>
        </div>
      )}

      <div role="tablist" aria-label="أقسام اللجنة" className="flex gap-1 bg-blue-tint rounded-[12px] p-1 overflow-x-auto">
        {SECS.map((s) => (
          <button key={s.key} type="button" role="tab" aria-selected={sec === s.key} onClick={() => setSec(s.key)}
            className={`flex-none inline-flex items-center gap-2 min-h-10 px-3.5 rounded-[9px] text-[14px] font-semibold cursor-pointer ${
              sec === s.key ? "bg-surface text-navy shadow-[0_1px_2px_rgba(15,26,44,.08)]" : "text-muted"}`}>
            <Icon name={s.icon} size={18} />
            {s.label}
            {(() => {
              const n = s.key === "tasks" ? data.tasks.length
                : s.key === "needs" ? needs.filter((x) => x.status === "new" || x.status === "to_buy").length
                  : s.key === "designs" ? designs.filter((x) => !x.cancelled && x.status === 2).length : 0;
              return n > 0 ? <span className="text-[12px] bg-surface rounded-full px-1.5">{n}</span> : null;
            })()}
          </button>
        ))}
      </div>

      {sec === "plan" ? (
        <div className="flex flex-col tabs:flex-row gap-4 items-start">
          <div className="flex-1 min-w-0 w-full flex flex-col gap-4">
            {segRows.length > 0 && (
              <Card>
                <CardTitle>
                  <Icon name="clock" size={22} className="text-blue" />
                  فقرات لجنتك في البرنامج
                </CardTitle>
                <ul className="flex flex-col">
                  {segRows.map((s) => (
                    <li key={s.id} className="border-t border-line first:border-t-0 py-2 flex flex-wrap justify-between gap-2 text-[14px]">
                      <span className="font-semibold">{s.title}</span>
                      <span className="text-muted">{s.where} · {durTxt(s.duration_min)}</span>
                    </li>
                  ))}
                </ul>
                <Caption>الفقرات يضعها قائد المشروع في الجدول. خطط لها هنا.</Caption>
              </Card>
            )}

            {(committee === "food" || hasMeetingParts) && (
              <Card>
                {committee === "food" && (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="w-10 h-10 rounded-[12px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none"><Icon name="users" size={20} /></span>
                    <span className="flex-1 min-w-[160px] flex flex-col">
                      <span className="text-[13px] text-muted">الحضور المتوقع لكل لقاء</span>
                      <span className="font-display font-semibold text-[20px]">{expected}</span>
                    </span>
                    <span className="text-[13px] text-muted">{data.attendance.participants} مشاركاً · {data.attendance.team} من الفريق</span>
                  </div>
                )}
                {hasMeetingParts && (
                  <div className="flex flex-col gap-2">
                    <span className="text-[13px] text-muted">عرض عناصر اللقاءات</span>
                    <div className="flex gap-2 overflow-x-auto pb-1 [&>button]:flex-none [&>button]:whitespace-nowrap">
                      <Pill on={mf === ""} onClick={() => setMf("")}>كل اللقاءات</Pill>
                      {data.meetings.map((m, k) => (
                        <Pill key={m.id} on={mf === m.id} onClick={() => setMf(mf === m.id ? "" : m.id)}>اللقاء {k + 1}</Pill>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            )}

            {parts.map((p) => {
              const st = statusOf(p.key);
              const all = itemsOf(p.key);
              const items = p.meeting && mf ? all.filter((i) => i.meeting_id === mf || !i.meeting_id) : all;
              const editable = canWrite && (st === "draft" || st === "returned");
              const note = noteOf(p.key);
              return (
                <Card key={p.key}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>{p.label}</CardTitle>
                    <Badge tone={PLAN_STATUS_TONE[st]}>{PLAN_STATUS_LABEL[st]}</Badge>
                  </div>
                  <Caption>{p.desc}</Caption>
                  {st === "returned" && note && (
                    <div className="rounded-[12px] bg-warning-bg text-[#8f5a00] p-3 text-[14px] flex gap-2">
                      <Icon name="warning" size={18} />
                      <span><b>ملاحظة قائد المشروع:</b> {note}</span>
                    </div>
                  )}
                  {items.length === 0 ? (
                    <div className="rounded-[12px] border border-dashed border-line-strong p-4 text-center text-[14px] text-muted">
                      {all.length && mf ? "لا عناصر في هذا اللقاء." : "لا عناصر بعد."}
                    </div>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {items.map((it) => {
                        const ml = meetingLabel(it.meeting_id);
                        const preview = p.fields.map((f) => { const t = fieldText(f, it.data[f.key]); return t ? `${f.label}: ${t}` : null; }).filter(Boolean).slice(0, 3);
                        return (
                          <li key={it.id}>
                            <button type="button" onClick={() => setItemDlg({ part: p, item: it })}
                              className="w-full text-start rounded-[12px] border border-line bg-surface hover:bg-page p-3 flex flex-col gap-1 cursor-pointer">
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[15px]">{it.title}</span>
                                {ml && <span className="text-[12px] text-blue bg-blue-tint rounded-full px-2 py-0.5">{ml}</span>}
                                {(() => {
                                  const miss = missingCore(p, it);
                                  return miss.length > 0 && (
                                    <span className="text-[12px] font-semibold text-accent-text bg-accent-tint rounded-full px-2 py-0.5">ناقص: {miss.join("، ")}</span>
                                  );
                                })()}
                              </span>
                              {preview.length > 0 && <span className="text-[13px] text-muted line-clamp-2 whitespace-pre-line">{preview.join(" · ")}</span>}
                            </button>
                            {committee === "sports" && p.key === "tournaments" && (() => {
                              const nT = Array.isArray(it.data.team_names) ? (it.data.team_names as string[]).filter((x) => typeof x === "string" && x.trim()).length : 0;
                              return (
                                <div className="flex flex-wrap items-center gap-2 px-1 pt-1.5 text-[13px]">
                                  <Badge tone="neutral">{nT ? `${nT} ${nT <= 10 ? "فرق" : "فريقاً"}` : "بدون فرق"}</Badge>
                                  <Link href={`/projects/${projectId}/committees/sports/tournament/${it.id}`} className="min-h-10 px-2 inline-flex items-center font-semibold">
                                    فتح البطولة
                                  </Link>
                                </div>
                              );
                            })()}
                            {p.fields.some((f) => f.key === "prepost") && it.data.prepost === "يوجد" && (() => {
                              const sm = quizSummary(quizzes.find((q) => q.item_id === it.id));
                              return (
                                <div className="flex flex-wrap items-center gap-2 px-1 pt-1.5 text-[13px]">
                                  <Badge tone={sm.tone}>{sm.text}</Badge>
                                  <button type="button" onClick={() => setQuizDlg(it)} className="min-h-10 px-2 font-semibold text-blue cursor-pointer">
                                    الأسئلة القبلية والبعدية
                                  </button>
                                </div>
                              );
                            })()}
                            {committee === "logistics" && p.key === "sites" && (() => {
                              const sm = siteCheckSummary(it.data.type as string | undefined, data.templates, data.siteChecks.filter((c) => c.item_id === it.id));
                              return (
                                <div className="flex flex-wrap items-center gap-2 px-1 pt-1.5 text-[13px]">
                                  <Badge tone={sm.done === 0 ? "neutral" : sm.issues ? "danger" : sm.done >= sm.total ? "success" : "warning"}>
                                    {sm.done === 0 ? "لم يُفحص" : sm.issues ? `${sm.issues} يحتاج معالجة` : sm.done >= sm.total ? "سليم" : `فُحص ${sm.done} من ${sm.total}`}
                                  </Badge>
                                  <button type="button" onClick={() => setSiteDlg(it)} className="min-h-10 px-2 font-semibold text-blue cursor-pointer">
                                    فحص الموقع
                                  </button>
                                </div>
                              );
                            })()}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {committee === "motivation" && p.key === "prizes" && all.length > 0 && (() => {
                    const cost = all.reduce((a, i) => a + (Number(i.data.cost) || 0), 0);
                    const qty = all.reduce((a, i) => a + (Number(i.data.qty) || 0), 0);
                    const over = data.prizesBudget > 0 && cost > data.prizesBudget;
                    return (
                      <div className={`rounded-[12px] p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[14px] ${over ? "bg-danger-bg" : "bg-page"}`}>
                        <span className="flex flex-col"><span className="text-[13px] text-muted">عدد الجوائز</span><b className="text-[17px]">{qty}</b></span>
                        <span className="flex flex-col"><span className="text-[13px] text-muted">التكلفة التقديرية</span><b className="text-[17px]">{formatSAR(cost)}</b></span>
                        <span className="flex flex-col">
                          <span className="text-[13px] text-muted">بند «الجوائز» المعتمد</span>
                          <b className="text-[17px]">{data.prizesBudget ? formatSAR(data.prizesBudget) : "غير محدد"}</b>
                        </span>
                        {over && <span className="sm:col-span-3 text-danger font-semibold">التكلفة تتجاوز بند الجوائز بـ{formatSAR(cost - data.prizesBudget)}.</span>}
                      </div>
                    );
                  })()}
                  <div className="flex flex-wrap gap-2">
                    {p.meeting && data.meetings.length > 1 && (editable || all.length > 0) && (
                      <Button onClick={() => { setPlanner(p); setPlannerPage(mf ? data.meetings.findIndex((m) => m.id === mf) : null); }}>
                        <Icon name="calendar" size={16} />
                        {editable ? "خطة اللقاءات" : "عرض خطة اللقاءات"}
                      </Button>
                    )}
                    {editable && (
                      <Button variant="ghost" onClick={() => setItemDlg({ part: p, item: null })}>
                        <Icon name="plus" size={16} />
                        إضافة {p.itemLabel}
                      </Button>
                    )}
                    {editable && p.copyFromPast && (
                      <Button variant="ghost" onClick={() => setCopyDlg({ part: p, kind: "past" })}>
                        <Icon name="archive" size={16} />
                        نسخ من مشروع سابق
                      </Button>
                    )}
                    {editable && committee === "media" && p.key === "recommendations" && data.templates.length > 0 && (
                      <Button variant="ghost" onClick={() => setRecsDlg(true)}>
                        <Icon name="book" size={16} />
                        من مكتبة التوصيات
                      </Button>
                    )}
                    {committee === "media" && p.key === "coverage" && st === "approved" && canSubmit && (
                      <Button disabled={pending} onClick={() => run(async () => {
                        const r = await generateMediaTasks(projectId);
                        if (r.ok) setNotice(r.count ? `أُنشئت ${r.count} مهمة رفع مواد لمسؤول الإعلامية.` : "كل المتطلبات محوّلة لمهام مسبقاً.");
                        return r;
                      })}>
                        <Icon name="task" size={16} />
                        تحويل المتطلبات لمهام
                      </Button>
                    )}
                    {editable && p.copyBetweenMeetings && data.meetings.length > 1 && all.some((i) => i.meeting_id) && (
                      <Button variant="ghost" onClick={() => setCopyDlg({ part: p, kind: "meeting" })}>
                        <Icon name="copy" size={16} />
                        نسخ إلى لقاءات أخرى
                      </Button>
                    )}
                    {canDecide && st === "submitted" && (
                      <>
                        <Button disabled={pending} onClick={() => run(() => decidePart(projectId, committee, p.key, "approve", ""))}>
                          <Icon name="check" size={16} />
                          اعتماد الجزء
                        </Button>
                        <Button variant="ghost" onClick={() => setReturnDlg(p)}>
                          <Icon name="back" size={16} />
                          إعادة للتعديل
                        </Button>
                      </>
                    )}
                    {canDecide && st === "approved" && (
                      <Button variant="ghost" onClick={() => setReturnDlg(p)}>
                        <Icon name="edit" size={16} />
                        إعادة فتح للتعديل
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}

            {lib && (
              <LibraryCard
                kind={lib}
                entries={data.library}
                projectId={projectId}
                userId={userId}
                canWrite={canWrite || canEditTemplates}
                canUse={canWrite && LIBS[lib].target.committee === committee && ["draft", "returned"].includes(statusOf(LIBS[lib].target.part))}
                pending={pending}
                onSave={(entry, title, d, after) => run(() => saveLibraryEntry(projectId, committee, lib, entry, title, d), after)}
                onArchive={(entry, after) => run(() => archiveLibraryEntry(projectId, committee, entry), after)}
                onRate={(entry, r, n, after) => run(() => rateLibraryEntry(projectId, committee, entry, r, n), after)}
                onUse={(e: LibEntry) => {
                  const part = parts.find((x) => x.key === LIBS[lib].target.part)!;
                  setPrefill({ part, title: e.title, data: e.data });
                }}
              />
            )}
          </div>

          <aside className="w-full tabs:w-[320px] flex-none flex flex-col gap-4">
            <Card>
              <CardTitle>
                <Icon name="checklist" size={22} className="text-blue" />
                أجزاء الخطة
              </CardTitle>
              <Caption>تُرفع على أجزاء: المكتمل يُرفع لقائد المشروع، وغير المكتمل يبقى عندك.</Caption>
              <ul className="flex flex-col gap-2">
                {parts.map((p) => {
                  const st = statusOf(p.key);
                  return (
                    <li key={p.key} className="flex items-center gap-2 text-[14px]">
                      <Icon name={st === "approved" ? "success" : st === "submitted" ? "hourglass" : st === "returned" ? "warning" : "edit"} size={18}
                        className={st === "approved" ? "text-success" : st === "returned" ? "text-danger" : "text-muted"} />
                      <span className="flex-1">{p.label}</span>
                      <span className="text-[12px] text-muted">{itemsOf(p.key).length ? arCount(itemsOf(p.key).length, ["عنصر واحد", "عنصران", "عناصر", "عنصراً"]) : "فارغ"}</span>
                    </li>
                  );
                })}
              </ul>
              {canSubmit && (
                <Button onClick={() => setSubmitDlg(true)} disabled={submittable.length === 0}>
                  <Icon name="send" size={18} />
                  رفع الأجزاء المكتملة للاعتماد
                </Button>
              )}
              {canSubmit && blocked.length > 0 && (
                <Caption>
                  لا يُرفع قبل إكمال الأساسي: {blocked.map((p) => `${p.label} (${incompleteOf(p).length})`).join("، ")}.
                </Caption>
              )}
              {canWrite && !canSubmit && <Caption>يرفع الخطة مسؤول اللجنة.</Caption>}
            </Card>
          </aside>
        </div>
      ) : sec === "tasks" ? (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>
              <Icon name="checklist" size={22} className="text-blue" />
              مهام اللجنة
            </CardTitle>
            <Link href={`/projects/${projectId}/tasks`} className="text-[14px] font-semibold">كل مهام المشروع</Link>
          </div>
          <Caption>المهمة تُغلق تلقائياً عند تسليم مخرجها المطلوب.</Caption>
          {data.tasks.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-line-strong p-4 text-center text-[14px] text-muted">لا مهام لهذه اللجنة بعد.</div>
          ) : (
            <ul className="flex flex-col">
              {data.tasks.map((t) => {
                const s = taskState(t.status as Parameters<typeof taskState>[0], t.due_on, new Date().toISOString().slice(0, 10));
                return (
                  <li key={t.id} className="border-t border-line first:border-t-0">
                    <Link href={`/projects/${projectId}/tasks?t=${t.id}`} className="flex flex-wrap items-center gap-3 py-2.5 no-underline text-navy hover:text-navy">
                      <span className="flex-1 min-w-[160px] flex flex-col">
                        <span className="font-semibold text-[14.5px]">{t.title}</span>
                        <span className="text-[13px] text-muted">{t.assignee?.full_name ?? ""}{t.due_on ? ` · ${formatDate(t.due_on)}` : ""}</span>
                      </span>
                      <Badge tone={s.tone}>{s.label}</Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : sec === "needs" ? (
        <NeedsBoard
          mode={committee === "logistics" ? "project" : "committee"}
          needs={needs}
          stock={stock}
          meetings={meetingOpts}
          projectId={projectId}
          committee={committee}
          requestCommittees={canWrite ? [committee] : []}
          canCancel={canWrite ? [committee] : []}
          processable={committee === "logistics" && canWrite ? [projectId] : []}
        />
      ) : sec === "designs" ? (
        <DesignsBoard
          designs={designs}
          meetings={meetingOpts}
          projectId={projectId}
          committee={committee}
          canRequest={canWrite}
          canApprove={canWrite ? [committee] : []}
          isVendor={false}
          openId={openDesign}
        />
      ) : (
        <Card>
          <CardTitle>
            <Icon name={SECS.find((s) => s.key === sec)!.icon} size={22} className="text-blue" />
            {SECS.find((s) => s.key === sec)!.label}
          </CardTitle>
          <div className="rounded-[12px] bg-blue-tint p-4 text-[14px] flex gap-2">
            <Icon name="info" size={18} className="text-blue" />
            {LATER[sec]}
          </div>
        </Card>
      )}

      {itemDlg && (
        <PlanItemDialog
          key={itemDlg.item?.id ?? `new-${itemDlg.part.key}`}
          part={itemDlg.part}
          item={itemDlg.item}
          meetings={meetingOpts}
          sources={sources}
          defaults={{
            meeting: itemDlg.part.meeting ? mf || null : null,
            data: committee === "food" && itemDlg.part.key === "meals" && expected > 0 ? { count: String(expected) } : undefined,
          }}
          editable={canWrite && ["draft", "returned"].includes(statusOf(itemDlg.part.key))}
          pending={pending}
          onClose={() => setItemDlg(null)}
          onSave={(title, meeting, d) =>
            run(() => savePlanItem({ project: projectId, committee, part: itemDlg.part.key, item: itemDlg.item?.id ?? null, title, meeting, data: d }), () => setItemDlg(null))}
          onDelete={itemDlg.item ? () => run(() => deletePlanItem(projectId, committee, itemDlg.item!.id), () => setItemDlg(null)) : undefined}
        />
      )}

      {copyDlg?.kind === "past" && (
        <CopyPastDialog
          projectId={projectId}
          committee={committee}
          part={copyDlg.part}
          meetings={meetingOpts}
          pending={pending}
          onClose={() => setCopyDlg(null)}
          onCopy={(ids, meeting) => run(() => copyPlanItems(projectId, committee, copyDlg.part.key, ids, meeting), () => setCopyDlg(null))}
        />
      )}

      {copyDlg?.kind === "meeting" && (
        <CopyMeetingDialog
          part={copyDlg.part}
          items={itemsOf(copyDlg.part.key)}
          meetings={meetingOpts}
          initialFrom={mf || null}
          pending={pending}
          onClose={() => setCopyDlg(null)}
          onCopy={(ids, to) => run(async () => {
            for (const t of to) {
              const r = await copyPlanItems(projectId, committee, copyDlg.part.key, ids, t);
              if (!r.ok) return r;
            }
            return { ok: true };
          }, () => setCopyDlg(null))}
        />
      )}

      {prefill && (
        <PlanItemDialog
          key={`prefill-${prefill.title}`}
          part={prefill.part}
          item={null}
          meetings={meetingOpts}
          sources={sources}
          defaults={{ meeting: prefill.part.meeting ? mf || null : null, data: prefill.data, title: prefill.title }}
          editable
          pending={pending}
          onClose={() => setPrefill(null)}
          onSave={(title, meeting, d) =>
            run(() => savePlanItem({ project: projectId, committee, part: prefill.part.key, item: null, title, meeting, data: d }), () => setPrefill(null))}
        />
      )}

      {quizDlg && (
        <QuizDialog projectId={projectId} committee={committee} itemId={quizDlg.id} title={quizDlg.title}
          quiz={quizzes.find((q) => q.item_id === quizDlg.id)} canWrite={canWrite} onClose={() => setQuizDlg(null)} />
      )}
      {siteDlg && (
        <SiteCheckDialog
          title={siteDlg.title}
          type={siteDlg.data.type as string | undefined}
          templates={data.templates}
          checks={data.siteChecks.filter((c) => c.item_id === siteDlg.id)}
          canCheck={canWrite}
          canEditTemplate={canEditTemplates || data.members.some((m) => m.is_head && m.user_id === userId)}
          pending={pending}
          onClose={() => setSiteDlg(null)}
          onSave={(rows) => run(() => saveSiteChecks(projectId, siteDlg.id, rows), () => setSiteDlg(null))}
          onAddTpl={(t) => run(() => addSiteTemplate(projectId, siteDlg.data.type as string, t))}
          onRemoveTpl={(id) => run(() => removeSiteTemplate(projectId, id))}
        />
      )}

      {recsDlg && (
        <MediaRecsDialog
          templates={data.templates}
          existing={itemsOf("recommendations").map((i) => i.title)}
          pending={pending}
          onClose={() => setRecsDlg(false)}
          onAdd={(recs) => run(() => addMediaRecs(projectId, recs), () => setRecsDlg(false))}
        />
      )}

      {planner && (
        <MeetingPlanner
          key={`${planner.key}:${itemsOf(planner.key).map((i) => `${i.id}${i.title}`).join("|")}`}
          part={planner}
          meetings={data.meetings.map((m) => ({ id: m.id, date: `${dayName(m.meeting_date)} ${formatDate(m.meeting_date)}` }))}
          items={itemsOf(planner.key)}
          initialMeeting={plannerPage}
          onPage={setPlannerPage}
          sources={sources}
          editable={canWrite && ["draft", "returned"].includes(statusOf(planner.key))}
          pending={pending}
          onClose={() => setPlanner(null)}
          onSave={(changes) => run(() => saveMeetingPlan(projectId, committee, planner.key, changes))}
        />
      )}

      {submitDlg && (
        <SubmitDialog
          parts={submittable}
          pending={pending}
          onClose={() => setSubmitDlg(false)}
          onSubmit={(keys, note) => run(() => submitParts(projectId, committee, keys, note), () => setSubmitDlg(false))}
        />
      )}

      {returnDlg && (
        <ReturnDialog
          part={returnDlg}
          reopen={statusOf(returnDlg.key) === "approved"}
          pending={pending}
          onClose={() => setReturnDlg(null)}
          onReturn={(note) => run(() => decidePart(projectId, committee, returnDlg.key, "return", note), () => setReturnDlg(null))}
        />
      )}
    </>
  );
}

function SubmitDialog({ parts, pending, onClose, onSubmit }: {
  parts: PartDef[]; pending: boolean; onClose: () => void; onSubmit: (keys: string[], note: string) => void;
}) {
  const [sel, setSel] = useState<string[]>(parts.map((p) => p.key));
  const [note, setNote] = useState("");
  const tog = (k: string) => setSel((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
  return (
    <Modal open onClose={onClose} title="رفع الأجزاء المكتملة" subtitle="لاعتماد قائد المشروع" icon="send"
      footer={
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={sel.length === 0 || pending} onClick={() => onSubmit(sel, note)}>
            <Icon name="send" size={16} />
            رفع ({sel.length})
          </Button>
        </div>
      }>
      <div className="flex flex-col gap-4">
        <Caption>اختر الأجزاء المكتملة فقط. ما لا تختاره يبقى عندك تكمله لاحقاً. الجزء المرفوع لا يُعدّل حتى يُقرَّر فيه.</Caption>
        <div className="flex flex-wrap gap-2">
          {parts.map((p) => <Pill key={p.key} on={sel.includes(p.key)} onClick={() => tog(p.key)}>{p.label}</Pill>)}
        </div>
        <Field label="ملاحظة لقائد المشروع (اختياري)">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </Field>
      </div>
    </Modal>
  );
}

function ReturnDialog({ part, reopen, pending, onClose, onReturn }: {
  part: PartDef; reopen: boolean; pending: boolean; onClose: () => void; onReturn: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <Modal open onClose={onClose} title={reopen ? "إعادة فتح الجزء للتعديل" : "إعادة الجزء للتعديل"} subtitle={part.label} icon="back"
      footer={
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={note.trim().length < 3 || pending} onClick={() => onReturn(note)}>{reopen ? "إعادة فتح" : "إعادة"}</Button>
        </div>
      }>
      <Field label="الملاحظة" hint="تصل لمسؤول اللجنة وتظهر فوق الجزء.">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="مثال: أضف المطاعم المرشحة لكل وجبة" />
      </Field>
    </Modal>
  );
}
