"use client";

import { arCount } from "@/lib/marketing";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/lib/roles";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Modal } from "@/components/ui/Modal";
import { Section, Surface } from "@/components/ui/Section";
import { Field, FormError, Textarea } from "@/components/settings/form";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  LEVELS, RATINGS, RATING_HINT, REPORT_STATUS, WHOS, WHO_LABEL, goalsFrom, overallOf, pct, summarize,
  type FeedbackForm, type Goal, type GoalLevel, type Rating, type ScoreRow, type Scores, type Who,
} from "@/lib/closing";
import type { ClosingData } from "@/lib/data/closing";
import { CloseView, type CloseProps } from "@/components/closing/CloseView";
import { ArchiveView, type ArchiveProps } from "@/components/closing/ArchiveView";
import {
  closeFeedback, completeEvaluation, decideReport, openFeedback, rateMember, reopenEvaluation, saveEvaluation, saveReport, submitReport,
} from "@/app/(app)/projects/[id]/closing/actions";

type Res = { ok: boolean; error?: string };

export function ClosingBoard(props: {
  projectId: string;
  projectName: string;
  data: ClosingData;
  cardGoals: string | null;
  editable: boolean;
  started: boolean;
  canDecide: boolean;
  userId: string;
  leaderId: string | null;
  base: string;
  initial: "eval" | "report" | "close" | "archive";
  close: CloseProps;
  archive: ArchiveProps;
}) {
  const router = useRouter();
  const [sec, setSec] = useState(props.initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });

  const { evaluation: ev, report } = props.data;
  const complete = ev?.status === "complete";
  const locked = report?.status === "submitted" || report?.status === "approved";
  const goals = goalsFrom(props.cardGoals, ev?.goals ?? []);
  const rated = props.data.team.filter((t) => t.user_id !== props.leaderId);
  const scores: Scores = complete ? ev!.scores : summarize(props.data.responses);
  const count = (w: Who) => (complete ? ev!.raters_by?.[w] ?? 0 : props.data.responses.filter((r) => r.who === w).length);
  const raters = WHOS.reduce((a, w) => a + count(w), 0);
  const overall = overallOf(scores);

  const kpis: [string, string, string][] = [
    ["الأهداف المتحققة", `${goals.filter((g) => g.level === "achieved").length} من ${goals.length}`, `${goals.filter((g) => g.level === "partial").length} جزئياً`],
    ["الرضا العام", overall ? `${overall} من 5` : "—", raters ? `${arCount(count("participant"), ["مشارك واحد", "مشاركان", "مشاركين", "مشاركاً"])} و${arCount(count("guardian"), ["ولي أمر واحد", "وليا أمر", "أولياء أمور", "ولي أمر"])}` : "لم يصل تقييم بعد"],
    ["تقييم الفريق", `${rated.filter((t) => t.rating).length} من ${rated.length}`, "أ إلى د"],
  ];

  return (
    <div className="flex flex-col gap-6">
      <div role="tablist" aria-label="أقسام الإغلاق" className="flex flex-wrap gap-1 bg-blue-tint rounded-[12px] p-1 self-start">
        {([["eval", "التقييم الختامي", "star"], ["report", "التقرير الختامي", "chart"], ["close", "الإغلاق", "lock"], ["archive", "الأرشيف", "archive"]] as const).map(([k, label, icon]) => (
          <button key={k} type="button" role="tab" aria-selected={sec === k} onClick={() => setSec(k)}
            className={`inline-flex items-center gap-2 min-h-10 px-3.5 rounded-[9px] text-[14px] font-semibold cursor-pointer ${
              sec === k ? "bg-surface text-navy shadow-[0_1px_2px_rgba(15,26,44,.08)]" : "text-muted"}`}>
            <Icon name={icon} size={18} />
            {label}
          </button>
        ))}
      </div>

      {!props.started && (sec === "eval" || sec === "report") && (
        <div className="rounded-[12px] bg-blue-tint p-3 text-[14px] flex gap-2">
          <Icon name="info" size={18} className="flex-none mt-0.5" />
          التقييم الختامي والتقرير يبدآن من مرحلة التنفيذ والمتابعة.
        </div>
      )}
      <FormError error={error} />

      {sec === "eval" ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {kpis.map(([l, v, s]) => (
              <div key={l} className="rounded-[12px] p-3 bg-surface shadow-[var(--shadow-card)] flex flex-col gap-0.5">
                <span className="text-[13px] text-muted">{l}</span>
                <span className="font-display font-semibold text-[26px] leading-9">{v}</span>
                <span className="text-[13px] text-muted">{s}</span>
              </div>
            ))}
          </div>

          <Section order={0} title="تحقق أهداف المشروع" lead="الأهداف من بطاقة المشروع. حدد لكل هدف هل تحقق.">
            <Surface className="py-1">
              {goals.length === 0 ? (
                <p className="m-0 py-4 text-[14px] text-muted">لا أهداف مكتوبة في البطاقة، فلا يلزم تقييمها.</p>
              ) : (
                <ul className="m-0 p-0 list-none flex flex-col">
                  {goals.map((g, i) => (
                    <li key={g.text} className="border-t border-line first:border-t-0 py-3 flex flex-col gap-2">
                      <span className="text-[15px] font-semibold">{g.text}</span>
                      {props.editable && !complete ? (
                        <div className="flex flex-wrap gap-2">
                          {LEVELS.map((l) => (
                            <Pill key={l.key} on={g.level === l.key} disabled={pending}
                              onClick={() => {
                                const next: Goal[] = goals.map((x, k) => (k === i ? { ...x, level: l.key as GoalLevel } : x));
                                run(() => saveEvaluation(props.projectId, next, ev?.note ?? ""));
                              }}>
                              {l.label}
                            </Pill>
                          ))}
                        </div>
                      ) : (
                        <LevelBadge level={g.level} />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Surface>
          </Section>

          <Section order={1} title="رأي المشاركين وأولياء الأمور"
            lead="رابط للمشاركين ورابط لأولياء الأمور، يُرسل كل واحد في قروبه ويُفتح بدون دخول. النتائج تظهر هنا مباشرة.">
            <Surface className="py-4 flex flex-col gap-4">
              {props.editable && !complete && (
                <FeedbackLinks forms={props.data.forms} base={props.base} project={props.projectName} pending={pending}
                  onOpen={() => run(() => openFeedback(props.projectId))}
                  onClose={() => run(() => closeFeedback(props.projectId))} />
              )}
              {raters === 0 ? (
                <p className="m-0 text-[14px] text-muted">لم يصل أي تقييم بعد.</p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {WHOS.map((w) => (
                    <div key={w} className="flex flex-col gap-3">
                      <span className="flex items-center justify-between gap-2 text-[14px]">
                        <b>{WHO_LABEL[w]}</b>
                        <span className="text-muted">{arCount(count(w), ["مقيّم واحد", "مقيّمان", "مقيّمين", "مقيّماً"])}</span>
                      </span>
                      {count(w) === 0 ? (
                        <span className="text-[14px] text-muted">لم يصل تقييم بعد.</span>
                      ) : (
                        <ul className="m-0 p-0 list-none flex flex-col gap-3">
                          {(scores[w] ?? []).map((x) => <ScoreBar key={x.q} s={x} />)}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {props.data.responses.some((r) => r.comment) && (
                <details className="rounded-[12px] bg-page p-3">
                  <summary className="cursor-pointer text-[14px] font-semibold min-h-6">
                    الملاحظات المكتوبة ({props.data.responses.filter((r) => r.comment).length})
                  </summary>
                  <ul className="m-0 mt-2 p-0 list-none flex flex-col gap-2">
                    {props.data.responses.filter((r) => r.comment).map((r, i) => (
                      <li key={i} className="text-[14px] border-t border-line pt-2 first:border-t-0 first:pt-0">
                        {r.comment}
                        <span className="text-[12px] text-muted"> · {r.who === "guardian" ? "ولي أمر" : "مشارك"} · {formatDate(r.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </Surface>
          </Section>

          {(props.editable || rated.some((t) => t.rating)) && (
            <Section order={2} title="تقييم الفريق"
              lead="يُحفظ في ملف كل مشرف في دليل المشرفين، ويساعد في اختيار الفرق القادمة. لا يراه أعضاء الفريق.">
              <Surface className="py-1">
                {rated.length === 0 ? (
                  <p className="m-0 py-4 text-[14px] text-muted">لا أعضاء في الفريق.</p>
                ) : (
                  <ul className="m-0 p-0 list-none flex flex-col">
                    {rated.map((t) => (
                      <li key={t.user_id} className="border-t border-line first:border-t-0 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                        <div className="flex-1 min-w-[180px] flex flex-col gap-0.5">
                          <span className="font-semibold text-[15px]">{t.name}</span>
                          <span className="text-[13px] text-muted">{t.roles.join("، ")}</span>
                        </div>
                        {props.editable && !complete && t.user_id !== props.userId ? (
                          <div role="radiogroup" aria-label={`تقييم ${t.name}`} className="flex gap-1.5">
                            {RATINGS.map((r) => (
                              <button key={r} type="button" role="radio" aria-checked={t.rating === r} title={RATING_HINT[r]} disabled={pending}
                                onClick={() => run(() => rateMember(props.projectId, t.user_id, t.rating === r ? null : (r as Rating), t.note ?? ""))}
                                className={`w-10 h-10 rounded-[10px] border font-display font-bold text-[16px] cursor-pointer disabled:opacity-60 ${
                                  t.rating === r ? "bg-navy text-white border-navy" : "bg-surface text-navy border-line-strong"}`}>
                                {r}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <Badge tone={t.rating ? "info" : "neutral"}>{t.rating ? `${t.rating} · ${RATING_HINT[t.rating]}` : "لم يُقيَّم"}</Badge>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Surface>
            </Section>
          )}

          <div className="rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-wrap items-center gap-3">
            <span className={`w-10 h-10 rounded-[12px] inline-flex items-center justify-center flex-none ${complete ? "bg-success-bg text-success" : "bg-blue-tint text-blue"}`}>
              <Icon name={complete ? "success" : "checklist"} size={22} />
            </span>
            <div className="flex-1 min-w-[200px] flex flex-col gap-0.5">
              <span className="font-semibold text-[15px]">{complete ? "التقييم الختامي مكتمل" : "إكمال التقييم"}</span>
              <span className="text-[13px] text-muted">
                {complete
                  ? `اكتمل ${formatDateTime(ev!.completed_at!)}. حُفظت تقييمات الفريق في ملفاتهم، وأُغلق تقييم المشاركين.`
                  : "يكتمل حين يتحدد مستوى كل هدف، ويصل رأي مقيّم واحد على الأقل، ويُقيَّم كل الفريق. بعدها يُغلق تقييم المشاركين."}
              </span>
            </div>
            {props.editable && (complete ? (
              !locked && (
                <Button variant="ghost" disabled={pending} onClick={() => run(() => reopenEvaluation(props.projectId))}>
                  <Icon name="edit" size={16} />
                  إعادة فتح التقييم
                </Button>
              )
            ) : (
              <Button disabled={pending} onClick={() => run(() => completeEvaluation(props.projectId))}>
                <Icon name="check" size={16} />
                إكمال التقييم
              </Button>
            ))}
          </div>
        </>
      ) : sec === "report" ? (
        <ReportView {...props} complete={complete} pending={pending} run={run} goals={goals} scores={scores} raters={raters} />
      ) : sec === "close" ? (
        <CloseView projectId={props.projectId} data={props.data} close={props.close} pending={pending} run={run} />
      ) : (
        <ArchiveView projectId={props.projectId} data={props.data} a={props.archive} />
      )}
    </div>
  );
}

function LevelBadge({ level }: { level: GoalLevel | null }) {
  const l = LEVELS.find((x) => x.key === level);
  return (
    <span className="self-start">
      <Badge tone={level === "achieved" ? "success" : level === "partial" ? "warning" : level === "missed" ? "danger" : "neutral"}>
        {l?.label ?? "لم يُحدد"}
      </Badge>
    </span>
  );
}

function ScoreBar({ s }: { s: ScoreRow }) {
  const w = s.v ? `${Math.round((s.v / 5) * 100)}%` : "0%";
  return (
    <li className="flex flex-col gap-1.5">
      <span className="flex flex-wrap justify-between gap-2 text-[14px]">
        <span className="font-semibold">{s.q}</span>
        <b className="font-display">{s.v ?? "—"} من 5</b>
      </span>
      <span className="h-2 rounded-full bg-surface-2 overflow-hidden" aria-hidden>
        <span className="block h-full rounded-full bg-blue" style={{ width: w }} />
      </span>
    </li>
  );
}

function FeedbackLinks({ forms, base, project, pending, onOpen, onClose }: {
  forms: FeedbackForm[]; base: string; project: string; pending: boolean; onOpen: () => void; onClose: () => void;
}) {
  const [copied, setCopied] = useState<Who | null>(null);
  const open = forms.length > 0 && forms.every((f) => f.open);
  if (!open) {
    return (
      <div className="rounded-[12px] bg-blue-tint p-3 flex flex-wrap items-center gap-3">
        <span className="flex-1 min-w-[200px] text-[14px]">
          {forms.length ? "التقييم مغلق الآن، ولا يقبل ردوداً جديدة." : "افتح التقييم بعد آخر لقاء، وأرسل كل رابط في قروب فئته."}
        </span>
        <Button disabled={pending} onClick={onOpen}>
          <Icon name="link" size={16} />
          {forms.length ? "إعادة فتح التقييم" : "فتح التقييم"}
        </Button>
      </div>
    );
  }
  return (
    <div className="rounded-[12px] bg-blue-tint p-3 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="success">مفتوح</Badge>
        <span className="flex-1 min-w-[180px] text-[14px] font-semibold">أرسل كل رابط في قروب فئته.</span>
        <Button variant="ghost" disabled={pending} onClick={onClose}>
          <Icon name="lock" size={16} />
          إغلاق التقييم
        </Button>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
        {WHOS.map((w) => {
          const f = forms.find((x) => x.who === w);
          if (!f) return null;
          const url = `${base}/f/${f.token}`;
          const msg = w === "guardian"
            ? `السلام عليكم، نسعد برأيكم في برنامج ${project}. التقييم لا يتجاوز دقيقة: ${url}`
            : `شاركنا رأيك في برنامج ${project}، التقييم لا يتجاوز دقيقة: ${url}`;
          return (
            <div key={w} className="rounded-[10px] bg-surface p-3 flex flex-col gap-2">
              <b className="text-[14px]">رابط {w === "participant" ? "المشاركين" : WHO_LABEL[w]}</b>
              <code dir="ltr" className="block rounded-[8px] bg-page px-2.5 py-1.5 text-[12px] break-all text-start">{url}</code>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => {
                  navigator.clipboard?.writeText(url).then(() => { setCopied(w); setTimeout(() => setCopied(null), 2000); }).catch(() => {});
                }}>
                  <Icon name={copied === w ? "check" : "copy"} size={16} />
                  {copied === w ? "نُسخ" : "نسخ الرابط"}
                </Button>
                <a className={buttonClass("ghost")} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(msg)}`}>
                  <Icon name="whatsapp" size={16} />
                  واتساب
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ReportView(props: {
  projectId: string; data: ClosingData; editable: boolean; canDecide: boolean; complete: boolean; pending: boolean;
  run: (fn: () => Promise<Res>, after?: () => void) => void; goals: Goal[]; scores: Scores; raters: number;
}) {
  const { report: r, stats: st } = props.data;
  const [edit, setEdit] = useState(false);
  const [decide, setDecide] = useState(false);
  const status = REPORT_STATUS[r?.status ?? "draft"];
  const canEdit = props.editable && (!r || r.status === "draft" || r.status === "returned");
  const att = st?.attendance ?? null;
  const spent = st ? pct(st.spent, st.planned) : null;

  const nums: [string, string, string][] = st ? [
    ["المشاركون", String(st.participants), st.target ? `من ${st.target} مستهدف` : "مسجلون"],
    ["الحضور", att !== null ? `${att}%` : "—", "متوسط اللقاءات"],
    ["اللقاءات", `${st.held} من ${st.meetings}`, "منفذة"],
    ["الميزانية", spent !== null ? `${spent}%` : "—", "مصروف من المعتمد"],
  ] : [];

  const lists: { title: string; icon: IconName; src: string; items: string[] }[] = [
    { title: "ما نجح", icon: "success", src: "يكتبه قائد المشروع", items: r?.went_well ?? [] },
    { title: "ما يحتاج تحسيناً", icon: "warning", src: "يكتبه قائد المشروع", items: r?.improve ?? [] },
    { title: "التوصيات", icon: "idea", src: "من صفحة الاجتماعات", items: (st?.recommendations ?? []).map((x) => x.body) },
    {
      title: "الأهداف", icon: "flag", src: "من التقييم الختامي",
      items: props.goals.map((g) => `${g.text}: ${LEVELS.find((l) => l.key === g.level)?.label ?? "لم يُحدد"}`),
    },
  ];

  return (
    <>
      <div className="rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-wrap items-center gap-3">
        <span className="w-10 h-10 rounded-[12px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
          <Icon name="chart" size={22} />
        </span>
        <div className="flex-1 min-w-[200px] flex flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[16px]">التقرير الختامي</span>
            <Badge tone={status.tone}>{status.label}</Badge>
          </span>
          <span className="text-[13px] text-muted">
            {r?.status === "approved"
              ? `اعتمده ${r.decider ?? "قائد المرحلة"} ${formatDate(r.decided_at!)}.`
              : r?.status === "submitted"
                ? `أُرسل ${formatDateTime(r.submitted_at!)}. يعتمده قائد المرحلة.`
                : "يُبنى من صفحات المشروع. أضف ما نجح وما يحتاج تحسيناً، ثم أرسله لقائد المرحلة."}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/projects/${props.projectId}/closing/print`} className={buttonClass("ghost")}>
            <Icon name="export" size={18} />
            تصدير
          </Link>
          {canEdit && (
            <Button variant="ghost" onClick={() => setEdit(true)}>
              <Icon name="edit" size={18} />
              كتابة الملاحظات
            </Button>
          )}
          {canEdit && (
            <Button disabled={props.pending || !props.complete} onClick={() => props.run(() => submitReport(props.projectId))}
              title={props.complete ? undefined : "أكمل التقييم الختامي أولاً"}>
              <Icon name="send" size={18} />
              إرسال للاعتماد
            </Button>
          )}
          {props.canDecide && (
            <Button onClick={() => setDecide(true)}>
              <Icon name="check" size={18} />
              قرار التقرير
            </Button>
          )}
        </div>
      </div>
      {canEdit && !props.complete && (
        <p className="m-0 text-[13px] text-muted">يُرسل التقرير بعد إكمال التقييم الختامي.</p>
      )}
      {r?.status === "returned" && r.decision_note && (
        <div className="rounded-[12px] bg-danger-bg text-danger p-3 text-[14px] flex gap-2">
          <Icon name="warning" size={18} className="flex-none mt-0.5" />
          ملاحظات قائد المرحلة: {r.decision_note}
        </div>
      )}

      {nums.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {nums.map(([l, v, s]) => (
            <div key={l} className="rounded-[12px] p-3 bg-surface shadow-[var(--shadow-card)] flex flex-col gap-0.5">
              <span className="text-[13px] text-muted">{l}</span>
              <span className="font-display font-semibold text-[24px] leading-9">{v}</span>
              <span className="text-[13px] text-muted">{s}</span>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {lists.map((l) => (
          <div key={l.title} className="rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-2">
            <span className="flex items-center gap-2 font-semibold text-[15px]">
              <Icon name={l.icon} size={18} className="text-blue" />
              {l.title}
              <span className="text-[12px] text-muted font-normal">· {l.src}</span>
            </span>
            {l.items.length === 0 ? (
              <span className="text-[14px] text-muted">لا شيء بعد.</span>
            ) : (
              <ul className="m-0 ps-5 flex flex-col gap-1 text-[14px]">
                {l.items.map((x, i) => <li key={i}>{x}</li>)}
              </ul>
            )}
          </div>
        ))}
      </div>
      {r?.leader_note && (
        <div className="rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-1">
          <span className="font-semibold text-[15px]">كلمة قائد المشروع</span>
          <p className="m-0 text-[14px] whitespace-pre-line">{r.leader_note}</p>
        </div>
      )}
      {st && (
        <p className="m-0 text-[13px] text-muted">
          الفريق: {arCount(st.team, ["مشرف واحد", "مشرفان", "مشرفين", "مشرفاً"])} في {arCount(st.committees, ["لجنة واحدة", "لجنتين", "لجان", "لجنة"])} · قرارات الاجتماعات: {st.decisions} · التغييرات المسجلة: {st.changes} · المواد الإعلامية: {st.media}
          {props.raters ? ` · الرضا العام ${overallOf(props.scores) ?? "—"} من 5 (${arCount(props.raters, ["مقيّم واحد", "مقيّمان", "مقيّمين", "مقيّماً"])})` : ""}
        </p>
      )}

      {edit && <EditDialog projectId={props.projectId} report={r} onClose={() => setEdit(false)} />}
      {decide && <DecideDialog projectId={props.projectId} onClose={() => setDecide(false)} />}
    </>
  );
}

function EditDialog({ projectId, report, onClose }: { projectId: string; report: ClosingData["report"]; onClose: () => void }) {
  const router = useRouter();
  const [well, setWell] = useState((report?.went_well ?? []).join("\n"));
  const [imp, setImp] = useState((report?.improve ?? []).join("\n"));
  const [note, setNote] = useState(report?.leader_note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const split = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
  return (
    <Modal open onClose={onClose} size="lg" title="ملاحظات التقرير" subtitle="كل سطر نقطة مستقلة" icon="edit"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={pending} onClick={() => start(async () => {
            setError(null);
            const r = await saveReport(projectId, split(well), split(imp), note);
            if (!r.ok) return setError(r.error);
            onClose();
            router.refresh();
          })}>{pending ? "جارٍ الحفظ…" : "حفظ"}</Button>
        </>
      }>
      <FormError error={error} />
      <Field label="ما نجح" hint="من محاضر التقييم وملاحظاتك.">
        <Textarea value={well} onChange={(e) => setWell(e.target.value)} rows={4} maxLength={4000} />
      </Field>
      <Field label="ما يحتاج تحسيناً">
        <Textarea value={imp} onChange={(e) => setImp(e.target.value)} rows={4} maxLength={4000} />
      </Field>
      <Field label="كلمة قائد المشروع (اختياري)">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} />
      </Field>
    </Modal>
  );
}

function DecideDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const router = useRouter();
  const [ok, setOk] = useState(true);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal open onClose={onClose} title="قرار التقرير الختامي" icon="chart"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={pending || (!ok && note.trim().length < 3)} onClick={() => start(async () => {
            setError(null);
            const r = await decideReport(projectId, ok, note);
            if (!r.ok) return setError(r.error);
            onClose();
            router.refresh();
          })}>تنفيذ القرار</Button>
        </>
      }>
      <FormError error={error} />
      <div className="flex flex-wrap gap-2">
        <Pill on={ok} onClick={() => setOk(true)}>اعتماد التقرير</Pill>
        <Pill on={!ok} onClick={() => setOk(false)}>إعادة بملاحظات</Pill>
      </div>
      <Field label={ok ? "ملاحظة (اختياري)" : "الملاحظات"} hint={ok ? "بعد الاعتماد يكتمل متطلب «التقرير الختامي معتمد»." : "تصل لقائد المشروع ليعدّل ويعيد الإرسال."}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} />
      </Field>
    </Modal>
  );
}
