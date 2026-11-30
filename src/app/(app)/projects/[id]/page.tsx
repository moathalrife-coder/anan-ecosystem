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

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 py-3 border-t border-line first:border-t-0 text-[15px]">
      <span className="text-muted">{k}</span>
      <span>{v}</span>
    </div>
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
      <Section order={0} title="وين وصلنا" lead={`المشروع في مرحلة «${PHASE_NAMES[cur - 1]}»، وهي المرحلة ${cur} من ${PHASE_NAMES.length}.`}>
        <Surface className="py-5 flex flex-col gap-5">
          <nav aria-label="مراحل المشروع" className="grid gap-x-2 gap-y-4 grid-cols-3 tabs:grid-cols-6">
            {PHASE_NAMES.map((name, i) => {
              const n = i + 1;
              const done = n < cur;
              const isCur = n === cur;
              const fill = done ? 100 : isCur ? pct : 0;
              return (
                <Link
                  key={name}
                  href={`/projects/${project.id}/stages?phase=${n}`}
                  aria-current={isCur ? "step" : undefined}
                  className="min-w-0 flex flex-col gap-2 p-1.5 -m-1.5 rounded-[10px] no-underline text-navy hover:bg-soft transition-colors"
                >
                  <span className={`h-2 rounded-full overflow-hidden ${isCur ? "bg-orange/20" : "bg-[#e8eef8]"}`}>
                    <span
                      className={`motion-fill block h-full rounded-full ${isCur ? "bg-orange" : "bg-blue"}`}
                      style={{ width: `${fill}%`, "--i": i } as React.CSSProperties}
                    />
                  </span>
                  <span className={`text-[13px] ${isCur ? "font-semibold text-navy" : done ? "text-navy" : "text-muted"}`}>
                    {n}. {name}
                  </span>
                </Link>
              );
            })}
          </nav>
          <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 gap-y-4 border-t border-line pt-5">
            {stats.map((s) => (
              <div key={s.label} className="flex flex-col-reverse gap-0.5 px-1 sm:border-s sm:first:border-s-0 border-line sm:ps-5 sm:first:ps-1">
                <dt className="text-[13px] text-muted">{s.label}</dt>
                <dd className={`m-0 font-display text-[32px] leading-[44px] font-bold ${s.hot ? "text-orange" : ""}`}>
                  <CountUp value={s.v} />
                  {s.unit}
                </dd>
              </div>
            ))}
          </dl>
        </Surface>
      </Section>

      {/* ٢. وش المطلوب: الانتقال المعلّق أو الناقص للانتقال، ثم مهامي */}
      <Section
        order={1}
        title="المطلوب الآن"
        lead={closed ? "المشروع مغلق، وكل صفحاته للقراءة فقط." : pendingTr ? "طلب الانتقال للمرحلة التالية ينتظر القرار." : missing.length ? "هذا ما ينقص المرحلة الحالية قبل طلب الانتقال." : "المرحلة الحالية مكتملة."}
      >
        <div className="flex flex-col gap-3">
          {closed ? (
            <Featured
              href={`/projects/${project.id}/closing?s=close`}
              icon="lock"
              badge={<Badge tone="neutral">مغلق</Badge>}
              title="المشروع مغلق"
              meta="الأرقام والملفات والتقرير محفوظة للرجوع إليها."
              action="تفاصيل الإغلاق"
            />
          ) : pendingTr ? (
            <Featured
              href={`/projects/${project.id}/stages`}
              icon="flag"
              badge={<Badge tone="warning">بانتظار قائد المرحلة</Badge>}
              title={`الانتقال إلى «${PHASE_NAMES[pendingTr.to_phase - 1]}»`}
              meta={`رُفع ${formatDateTime(pendingTr.created_at)}`}
              action={canDecide ? "مراجعة الطلب" : "التفاصيل"}
            />
          ) : missing.length === 0 ? (
            <Featured
              href={cur < 6 ? `/projects/${project.id}/stages` : `/projects/${project.id}/closing?s=close`}
              icon="success"
              badge={<Badge tone="success">جاهزة ١٠٠٪</Badge>}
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
      <Section order={2} title="عن المشروع">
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
        <Section order={3} title="آخر التغييرات"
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

function Featured({ href, icon, badge, title, meta, action }: {
  href: string; icon: "flag" | "success" | "lock"; badge: React.ReactNode; title: string; meta: string; action: string;
}) {
  return (
    <Link href={href} className="group motion-lift no-underline text-navy hover:text-navy bg-surface rounded-[16px] shadow-[var(--shadow-card)] p-5 sm:p-6 flex flex-wrap items-center gap-4 border-s-4 border-orange">
      <span className="w-12 h-12 rounded-[14px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
        <Icon name={icon} size={24} />
      </span>
      <span className="flex-1 min-w-[200px] flex flex-col gap-1">
        <span className="self-start">{badge}</span>
        <span className="font-display font-semibold text-[20px] leading-8">{title}</span>
        <span className="text-[13px] text-muted">{meta}</span>
      </span>
      <span className="inline-flex items-center gap-2 rounded-[12px] bg-blue text-white font-semibold text-[15px] min-h-11 px-5 group-hover:bg-[#2d539a]">
        {action}
        <Icon name="forward" size={18} />
      </span>
    </Link>
  );
}

function ReqRow({ title, owner, auto }: { title: string; owner: string; auto: boolean }) {
  return (
    <li className="flex items-start gap-3 py-3 border-t border-line first:border-t-0">
      <span className="w-9 h-9 rounded-[10px] bg-warning-bg text-warning inline-flex items-center justify-center flex-none">
        <Icon name="clock" size={18} />
      </span>
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="text-[15px] font-semibold">{title}</span>
        <span className="text-[13px] text-muted">{auto ? `يكتمل تلقائياً · ${owner}` : `يؤكده ${owner}`}</span>
      </span>
    </li>
  );
}
