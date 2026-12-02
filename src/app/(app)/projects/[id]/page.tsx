import type React from "react";
import Link from "next/link";
import { getProject, getProjectStages } from "@/lib/data/projects";
import { listTasks } from "@/lib/data/tasks";
import { getCurrentUser } from "@/lib/auth/session";
import { PHASE_NAMES } from "@/lib/roles";
import { canDecideAdvance, canWriteProject, isLocked } from "@/lib/proposals";
import { getRules } from "@/lib/data/approvals";
import { getChanges } from "@/lib/data/changes";
import { KIND, STATUS, changeTitle, statusLabel } from "@/lib/changes";
import { dueText, riyadhToday, TEAM_STATUS_LABEL, TEAM_STATUS_TONE } from "@/lib/team";
import { formatDate, formatDateTime } from "@/lib/format";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { CountUp } from "@/components/ui/CountUp";
import { MoreList, Section, Surface } from "@/components/ui/Section";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { PhaseDot } from "@/components/ui/PhaseTrack";

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 py-3 border-t border-line first:border-t-0 text-[15px]">
      <span className="text-muted">{k}</span>
      <span>{v}</span>
    </div>
  );
}

/** دائرة نسبة صغيرة (إنفوجرافيك): الممتلئ أزرق، والباقي أزرق فاتح */
function Ring({ pct }: { pct: number }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  return (
    <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden className="flex-none -rotate-90">
      <circle cx="26" cy="26" r={r} fill="none" stroke="var(--color-surface-2)" strokeWidth="7" />
      <circle cx="26" cy="26" r={r} fill="none" stroke="var(--color-primary-soft)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(c * pct) / 100} ${c}`} />
    </svg>
  );
}

/** نظرة المشروع: شاشة قصصية (دليل التصميم §3) */
export default async function ProjectOverview({ params }: PageProps<"/projects/[id]">) {
  const { id } = await params;
  const user = await getCurrentUser();
  const today = riyadhToday();
  const project = (await getProject(id))!;
  const [{ requirements, transitions }, tasks, rules, allChanges] = await Promise.all([getProjectStages(id), listTasks(id), getRules(), getChanges(id, 6)]);
  const changes = allChanges.filter((c) => c.status !== "cancelled").slice(0, 3);
  const cur = project.current_phase;
  const list = requirements.filter((r) => r.phase === cur);
  const ready = list.filter((r) => r.done_at || r.exception_note).length;
  const missing = list.filter((r) => !r.done_at && !r.exception_note);
  const pct = list.length ? Math.round((ready / list.length) * 100) : 100;
  const pendingTr = transitions.find((t) => t.status === "pending");
  const closed = isLocked(project);
  const canEdit = canWriteProject(user.id, user.assignments, project);
  const canDecide = !closed && canDecideAdvance(user.assignments, project, rules);
  const canAdvance = canEdit && !pendingTr && cur < 6;

  const open = tasks.filter((t) => t.status === "open" || t.status === "returned" || t.status === "review");
  const late = open.filter((t) => t.status !== "review" && t.due_on && t.due_on < today);
  const mine = open
    .filter((t) => t.assignee_id === user.id && t.status !== "review")
    .sort((a, b) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999"));

  const stats = [
    { label: "جاهزية المرحلة", v: pct, unit: "٪", hot: false },
    { label: "متطلبات ناقصة", v: missing.length, hot: missing.length > 0 },
    { label: "مهام مفتوحة", v: open.length, hot: false },
    { label: "مهام متأخرة", v: late.length, hot: late.length > 0 },
  ];

  return (
    <div className="flex flex-col gap-8">
      {/* ١. وين وصلنا: الرحلة والأرقام */}
      <Section order={0} num={1} title="وين وصلنا" lead={`المشروع في مرحلة «${PHASE_NAMES[cur - 1]}»، وهي المرحلة ${cur} من ${PHASE_NAMES.length}.`}>
        <div className="flex flex-col gap-3">
          {/* الخط الزمني: المراحل نقاط على خط، والحالية نقطة عنان البرتقالية */}
          <Surface className="py-5">
            <nav aria-label="مراحل المشروع" className="flex flex-col sm:flex-row">
              {PHASE_NAMES.map((name, i) => {
                const n = i + 1;
                const done = n < cur;
                const isCur = n === cur;
                const fill = done ? 100 : isCur ? pct : 0;
                const last = n === PHASE_NAMES.length;
                return (
                  <Link
                    key={name}
                    href={`/projects/${project.id}/stages?phase=${n}`}
                    aria-current={isCur ? "step" : undefined}
                    className="group flex-1 min-w-0 flex sm:flex-col gap-3 sm:gap-2.5 no-underline text-navy hover:text-navy"
                  >
                    <span className="flex flex-col sm:flex-row items-center w-5 sm:w-auto flex-none">
                      <span className="w-5 h-5 inline-flex items-center justify-center flex-none"><PhaseDot state={done ? "done" : isCur ? "current" : "next"} size="lg" /></span>
                      <span className={`${last ? "invisible" : ""} flex-1 w-[3px] min-h-6 sm:min-h-0 sm:w-auto sm:h-[3px] my-1 sm:my-0 sm:mx-2 rounded-full bg-surface-2 overflow-hidden`}>
                        <span className="sm:hidden block w-full rounded-full bg-primary-soft" style={{ height: `${fill}%` }} />
                        <span className="hidden sm:block motion-fill h-full rounded-full bg-primary-soft" style={{ width: `${fill}%`, "--i": i } as React.CSSProperties} />
                      </span>
                    </span>
                    <span className={`pb-3 sm:pb-0 sm:pe-3 text-[14px] leading-6 group-hover:underline ${isCur ? "font-bold" : done ? "" : "text-muted"}`}>
                      <span className="text-muted font-normal">{n}. </span>{name}
                      {isCur && <span className="block text-[13px] font-normal text-accent-text">الحالية · جاهزيتها {pct}٪</span>}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </Surface>
          {/* الأرقام: كل رقم في خلية (بينتو)، والجاهزية دائرة نسبة (إنفوجرافيك) */}
          <dl className="m-0 grid grid-cols-2 tabs:grid-cols-4 gap-3">
            {stats.map((s, i) => (
              <div key={s.label} className="bg-card rounded-[24px] p-5 shadow-[var(--shadow-card)] flex items-center justify-between gap-3 min-w-0">
                <div className="flex flex-col gap-1 min-w-0">
                  <dt className="text-[14px] leading-5 font-bold text-muted">{s.label}</dt>
                  <dd className={`m-0 font-display text-[32px] leading-[42px] sm:text-[36px] sm:leading-[46px] font-bold whitespace-nowrap ${s.hot ? "text-accent-text" : "text-primary"}`}>
                    <CountUp value={s.v} />
                    {s.unit}
                  </dd>
                </div>
                {i === 0 && <Ring pct={pct} />}
              </div>
            ))}
          </dl>
        </div>
      </Section>

      {/* ٢. وش المطلوب: الانتقال المعلّق أو الناقص للانتقال، ثم مهامي */}
      <Section
        order={1}
        num={2}
        title="المطلوب الآن"
        lead={closed ? "المشروع مغلق، وكل صفحاته للقراءة فقط." : pendingTr ? "طلب الانتقال للمرحلة التالية ينتظر القرار." : missing.length ? "هذا ما ينقص المرحلة الحالية قبل طلب الانتقال." : "المرحلة الحالية مكتملة."}
      >
        <div className="flex flex-col gap-3">
          {closed ? (
            <Featured
              href={`/projects/${project.id}/closing?s=close`}
              icon="lock"
              state="مغلق" tone="calm"
              title="المشروع مغلق"
              meta="الأرقام والملفات والتقرير محفوظة للرجوع إليها."
              action="تفاصيل الإغلاق"
            />
          ) : pendingTr ? (
            <Featured
              href={`/projects/${project.id}/stages`}
              icon="flag"
              state="بانتظار قائد المرحلة" tone="accent"
              title={`الانتقال إلى «${PHASE_NAMES[pendingTr.to_phase - 1]}»`}
              meta={`رُفع ${formatDateTime(pendingTr.created_at)}`}
              action={canDecide ? "مراجعة الطلب" : "التفاصيل"}
            />
          ) : missing.length === 0 ? (
            <Featured
              href={cur < 6 ? `/projects/${project.id}/stages` : `/projects/${project.id}/closing?s=close`}
              icon="success"
              state="جاهزة ١٠٠٪" tone="success"
              title={cur < 6 ? `المرحلة جاهزة للانتقال إلى «${PHASE_NAMES[cur]}»` : "المشروع جاهز للإغلاق"}
              meta={cur < 6
                ? canAdvance ? "ارفع طلب الانتقال لقائد المرحلة." : "يرفع قائد المشروع طلب الانتقال."
                : "راجع قائمة الإغلاق، ثم ارفع طلب الإغلاق لقائد المرحلة."}
              action={cur < 6 ? (canAdvance ? "طلب الانتقال" : "المراحل") : "قائمة الإغلاق"}
            />
          ) : (
            <Surface>
              <ul className="m-0 p-0 list-none flex flex-col">
                {missing.slice(0, 4).map((r) => (
                  <ReqRow key={r.id} title={r.title} owner={r.owner_label} auto={r.mode === "auto"} />
                ))}
              </ul>
              <MoreList count={missing.length - 4}>
                <ul className="m-0 p-0 list-none flex flex-col">
                  {missing.slice(4).map((r) => (
                    <ReqRow key={r.id} title={r.title} owner={r.owner_label} auto={r.mode === "auto"} />
                  ))}
                </ul>
              </MoreList>
              <div className="border-t border-line py-3">
                <ButtonLink href={`/projects/${project.id}/stages`} variant={canEdit ? "primary" : "link"}>
                  {canEdit ? "إكمال المتطلبات" : "المراحل والجاهزية"}
                  <Icon name="forward" size={16} />
                </ButtonLink>
              </div>
            </Surface>
          )}

          {mine.length > 0 && (
            <Surface>
              <p className="m-0 pt-3 pb-1 text-[13px] font-semibold text-muted">مهامك في هذا المشروع</p>
              <ul className="m-0 p-0 list-none flex flex-col">
                {mine.slice(0, 3).map((t) => (
                  <li key={t.id} className="border-t border-line first:border-t-0">
                    <Link href={`/projects/${project.id}/tasks?t=${t.id}`} className="group no-underline text-navy hover:text-navy flex items-center gap-3 min-h-14 py-2 -mx-3 px-3 rounded-[12px] transition-colors hover:bg-soft">
                      <span className="flex-1 min-w-0 flex flex-col">
                        <span className="text-[15px] font-semibold">{t.title}</span>
                        <span className="text-[13px] text-muted">{t.status === "returned" ? "مُعادة للتعديل" : t.due_on ? dueText(t.due_on, today) : "بلا موعد"}</span>
                      </span>
                      <Icon name="forward" size={16} className="text-blue transition-transform group-hover:-translate-x-1" />
                    </Link>
                  </li>
                ))}
              </ul>
              {mine.length > 3 && (
                <div className="border-t border-line py-2">
                  <ButtonLink href={`/projects/${project.id}/tasks`} variant="link">كل مهامك ({mine.length})</ButtonLink>
                </div>
              )}
            </Surface>
          )}
        </div>
      </Section>

      {/* ٣. التفاصيل */}
      <Section order={2} num={3} title="عن المشروع">
        <Surface>
          <Row k="نوع المشروع" v={project.type?.name ?? "—"} />
          <Row k="قائد المرحلة" v={project.stage_leader?.full_name ?? "لم يُحدد"} />
          <Row k="المدة" v={project.starts_on && project.ends_on ? `${formatDate(project.starts_on)} إلى ${formatDate(project.ends_on)}` : "—"} />
          <Row k="عدد اللقاءات" v={project.meetings_count?.toString() ?? "—"} />
          <Row k="العدد المستهدف" v={project.target_count?.toString() ?? "—"} />
          <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 py-3 border-t border-line text-[15px] items-center">
            <span className="text-muted">الفريق</span>
            <span>
              <Badge tone={TEAM_STATUS_TONE[project.team_status]}>{TEAM_STATUS_LABEL[project.team_status]}</Badge>
            </span>
          </div>
          {project.proposal_id && (
            <div className="border-t border-line py-3">
              <Link href={`/projects/proposals/${project.proposal_id}`} className="text-[15px] inline-flex items-center gap-1.5 min-h-10">
                <Icon name="link" size={16} />
                المقترح المعتمد
              </Link>
            </div>
          )}
        </Surface>
      </Section>

      {/* ٤. آخر التغييرات */}
      {changes.length > 0 && (
        <Section order={3} num={4} title="آخر التغييرات"
          action={<Link href={`/projects/${id}/changes`} className="inline-flex items-center gap-1 min-h-10 text-[14px] font-semibold">السجل كاملاً<Icon name="forward" size={16} /></Link>}>
          <Surface className="py-1">
            <ul className="m-0 p-0 list-none flex flex-col">
              {changes.map((c) => (
                <li key={c.id} className="border-t border-line first:border-t-0">
                  <Link href={`/projects/${id}/changes?c=${c.id}`} className="min-h-14 py-2 flex items-center gap-3 no-underline text-navy hover:text-navy">
                    <Icon name={KIND[c.kind].icon} size={20} className="text-blue flex-none" />
                    <span className="flex-1 min-w-0 flex flex-col">
                      <span className="text-[15px] font-semibold truncate">{changeTitle(c)}</span>
                      <span className="text-[13px] text-muted">{formatDate(c.created_at)}</span>
                    </span>
                    <Badge tone={STATUS[c.status].tone}>{statusLabel(c)}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          </Surface>
        </Section>
      )}
    </div>
  );
}

function Featured({ href, icon, state, tone, title, meta, action }: {
  href: string; icon: "flag" | "success" | "lock"; state: string; tone: "accent" | "calm" | "success"; title: string; meta: string; action: string;
}) {
  return <FeatureCard href={href} icon={icon} state={state} tone={tone} title={title} meta={meta} action={action} />;
}

function ReqRow({ title, owner, auto }: { title: string; owner: string; auto: boolean }) {
  return (
    <li className="flex items-start gap-3 py-3 border-t border-line first:border-t-0">
      <span className="w-9 h-9 rounded-[12px] bg-warning-bg text-warning inline-flex items-center justify-center flex-none">
        <Icon name="clock" size={18} />
      </span>
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="text-[15px] font-semibold">{title}</span>
        <span className="text-[13px] text-muted">{auto ? `يكتمل تلقائياً · ${owner}` : `يدوي · ${owner}`}</span>
      </span>
    </li>
  );
}
