import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listProjects } from "@/lib/data/projects";
import { listProposals } from "@/lib/data/proposals";
import { listTasks } from "@/lib/data/tasks";
import { canDecideAdvance, canDecideStep, WRITER_ROLES } from "@/lib/proposals";
import { canDecideTeam, committeeOf, dueText, riyadhToday, TEAM_STATUS_LABEL, TEAM_STATUS_TONE } from "@/lib/team";
import { PHASE_NAMES, ROLE_LABEL, SECTION_LABEL, STAGE_LABEL, describeAssignment, type IconName } from "@/lib/roles";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";

export const metadata: Metadata = { title: "لوحتي" };

type InboxItem = { key: string; title: string; meta: string; icon: IconName; state: string; tone: "warning" | "info" | "danger" | "success"; href: string; action: string };

export default async function HomePage() {
  const user = await getCurrentUser();
  const today = riyadhToday();
  const supabase = await createClient();
  const field = user.roles.some((r) => WRITER_ROLES.includes(r));

  const [projects, proposals, tasks, transitions, reqs] = await Promise.all([
    field || user.roles.includes("accountant") ? listProjects() : Promise.resolve([]),
    field ? listProposals() : Promise.resolve([]),
    field ? listTasks() : Promise.resolve([]),
    field ? supabase.from("phase_transitions").select("id, project_id, to_phase, created_at").eq("status", "pending") : Promise.resolve({ data: [] }),
    field ? supabase.from("project_requirements").select("project_id, phase, done_at, exception_note") : Promise.resolve({ data: [] }),
  ]);
  const byId = Object.fromEntries(projects.map((p) => [p.id, p]));
  const active = projects.filter((p) => p.status === "active");

  // ---------------------------------------------------------------- ما ينتظر قرارك
  const inbox: InboxItem[] = [];
  proposals
    .filter((p) => p.status === "submitted" && p.step && canDecideStep(user.assignments, p.step, p.section, p.stage_level))
    .forEach((p) =>
      inbox.push({
        key: `p${p.id}`,
        title: p.step === "commission" ? `تعميد مقترح: ${p.name}` : `مقترح: ${p.name}`,
        meta: `${p.author?.full_name ?? ""} · ${STAGE_LABEL[p.stage_level]}`,
        icon: p.step === "commission" ? "flag" : "idea",
        state: p.step === "commission" ? "جاهز للتعميد" : "بانتظار قرارك",
        tone: p.step === "commission" ? "info" : "warning",
        href: `/projects/proposals/${p.id}`,
        action: p.step === "commission" ? "تعميد" : "مراجعة",
      }),
    );
  projects
    .filter((p) => canDecideTeam(user.assignments, p))
    .forEach((p) =>
      inbox.push({
        key: `t${p.id}`,
        title: `فريق ${p.name}`,
        meta: `رفعه قائد المشروع · ${TEAM_STATUS_LABEL[p.team_status]}`,
        icon: "users",
        state: "بانتظار الاعتماد",
        tone: "warning",
        href: `/projects/${p.id}/team`,
        action: "مراجعة الفريق",
      }),
    );
  ((transitions.data ?? []) as { id: string; project_id: string; to_phase: number }[])
    .filter((t) => byId[t.project_id] && canDecideAdvance(user.assignments, byId[t.project_id]))
    .forEach((t) =>
      inbox.push({
        key: `x${t.id}`,
        title: `الانتقال إلى «${PHASE_NAMES[t.to_phase - 1]}»`,
        meta: byId[t.project_id].name,
        icon: "flag",
        state: "بانتظار القرار",
        tone: "warning",
        href: `/projects/${t.project_id}/stages`,
        action: "مراجعة",
      }),
    );
  tasks
    .filter((t) => t.status === "review" && t.reviewer_id === user.id)
    .forEach((t) =>
      inbox.push({
        key: `r${t.id}`,
        title: `مخرج: ${t.title}`,
        meta: `${t.project?.name ?? ""} · ${t.assignee?.full_name ?? ""}`,
        icon: "checklist",
        state: "بانتظار مراجعتك",
        tone: "warning",
        href: `/projects/${t.project_id}/tasks?t=${t.id}`,
        action: "مراجعة",
      }),
    );
  const decisions = inbox.length;

  const mine = tasks.filter((t) => t.assignee_id === user.id && (t.status === "open" || t.status === "returned"));
  const late = mine.filter((t) => t.due_on && t.due_on < today);
  mine
    .filter((t) => t.status === "returned" || (t.due_on && t.due_on < today))
    .forEach((t) =>
      inbox.push({
        key: `m${t.id}`,
        title: t.title,
        meta: `${t.project?.name ?? ""} · ${committeeOf(t.committee)}`,
        icon: "clock",
        state: t.status === "returned" ? "مُعادة للتعديل" : dueText(t.due_on, today),
        tone: "danger",
        href: `/projects/${t.project_id}/tasks?t=${t.id}`,
        action: "إنجاز",
      }),
    );

  const week = new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10);
  const agenda = mine.filter((t) => t.due_on && t.due_on >= today && t.due_on <= week).sort((a, b) => a.due_on!.localeCompare(b.due_on!));
  const lateAll = tasks.filter((t) => (t.status === "open" || t.status === "returned") && t.due_on && t.due_on < today).length;

  // ---------------------------------------------------------------- الجاهزية
  const readiness = (pid: string, phase: number) => {
    const list = ((reqs.data ?? []) as { project_id: string; phase: number; done_at: string | null; exception_note: string | null }[]).filter(
      (r) => r.project_id === pid && r.phase === phase,
    );
    if (!list.length) return null;
    return Math.round((list.filter((r) => r.done_at || r.exception_note).length / list.length) * 100);
  };

  const role = user.activeRole;
  const scope = user.assignments.filter((a) => a.role === role).map(describeAssignment)[0] ?? (role ? ROLE_LABEL[role] : "");
  const summary =
    decisions > 0
      ? `عندك ${decisions === 1 ? "قرار ينتظرك" : decisions === 2 ? "قراران ينتظرانك" : `${decisions} قرارات تنتظرك`}.`
      : late.length > 0
        ? `عندك ${late.length === 1 ? "مهمة متأخرة" : `${late.length} مهام متأخرة`}.`
        : "لا شيء ينتظرك الآن.";

  const stats: { label: string; scope: string; v: number; icon: IconName; tile: string; href: string; hot?: boolean }[] = [
    { label: "تنتظر قرارك", scope: "مقترحات وفرق وانتقال مراحل ومخرجات", v: decisions, icon: "hourglass", tile: "bg-[#fdebd9] text-navy", href: "#inbox", hot: decisions > 0 },
    { label: "مهامي المتأخرة", scope: "عليك أنت", v: late.length, icon: "clock", tile: "bg-danger-bg text-danger", href: "/tasks" },
    { label: "مهام متأخرة", scope: "في كل مشاريعك", v: lateAll, icon: "warning", tile: "bg-warning-bg text-[#8f5a00]", href: "/tasks" },
    { label: "مشاريع قائمة", scope: "ضمن صلاحياتك", v: active.length, icon: "projects", tile: "bg-blue-tint text-blue", href: "/projects" },
  ];

  return (
    <PageBody>
      <TitleTile
        crumb={scope || "لوحتي"}
        title={`أهلاً ${user.fullName}`}
        meta={<span>{summary}</span>}
        actions={
          field ? (
            <ButtonLink href="/projects/proposals/new" variant="onNavy">
              <Icon name="plus" size={18} />
              مقترح مشروع جديد
            </ButtonLink>
          ) : undefined
        }
      />

      {!field ? (
        <Card>
          <CardTitle>
            <Icon name="info" size={24} className="text-blue" />
            لوحتك
          </CardTitle>
          <Caption>
            {user.assignments.length === 0
              ? "لم يُسند لك دور بعد. تواصل مع مدير المشاريع."
              : "صفحات دورك تُبنى في مراحلها القادمة، وتظهر هنا أرقامها وما ينتظرك فيها."}
          </Caption>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 grid-cols-2 tabs:grid-cols-4">
            {stats.map((s) => (
              <Link
                key={s.label}
                href={s.href}
                className={`rounded-[16px] bg-surface p-4 flex flex-col gap-2 no-underline text-navy hover:text-navy shadow-[var(--shadow-card)] ${
                  s.hot ? "ring-2 ring-orange" : ""
                }`}
              >
                <span className={`w-10 h-10 rounded-[12px] inline-flex items-center justify-center ${s.tile}`}>
                  <Icon name={s.icon} size={22} />
                </span>
                <span className="font-display text-[28px] font-bold leading-8">{s.v}</span>
                <span className="flex flex-col">
                  <span className="text-[14.5px] font-semibold">{s.label}</span>
                  <span className="text-[12.5px] text-muted">{s.scope}</span>
                </span>
              </Link>
            ))}
          </div>

          <div className="flex flex-col tabs:flex-row gap-4 items-start">
            <Card className="flex-1 min-w-0 w-full">
              <span id="inbox" aria-hidden />
              <CardTitle>
                <Icon name="hourglass" size={24} className="text-blue" />
                تنتظرك
              </CardTitle>
              {inbox.length === 0 ? (
                <Caption>لا شيء ينتظرك الآن. ستظهر هنا القرارات المطلوبة منك والمهام المتأخرة.</Caption>
              ) : (
                <ul className="m-0 p-0 list-none flex flex-col">
                  {inbox.map((i) => (
                    <li key={i.key} className="border-t border-line first:border-t-0">
                      <Link href={i.href} className="no-underline text-navy hover:text-navy flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5 min-h-12">
                        <span className="w-9 h-9 rounded-[10px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
                          <Icon name={i.icon} size={18} />
                        </span>
                        <span className="flex-1 min-w-[180px] flex flex-col">
                          <span className="font-semibold text-[14.5px]">{i.title}</span>
                          <span className="text-[13px] text-muted">{i.meta}</span>
                        </span>
                        <Badge tone={i.tone}>{i.state}</Badge>
                        <span className="text-[14px] font-semibold text-blue">{i.action}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="w-full tabs:w-[360px] flex-none">
              <CardTitle className="text-[16px]!">
                <Icon name="calendar" size={22} className="text-blue" />
                الأيام السبعة القادمة
              </CardTitle>
              {agenda.length === 0 ? (
                <Caption>لا مواعيد على مهامك في الأيام السبعة القادمة. مواعيد اللقاءات تظهر هنا بعد بناء الجدول.</Caption>
              ) : (
                <ul className="m-0 p-0 list-none flex flex-col gap-2">
                  {agenda.map((t) => (
                    <li key={t.id}>
                      <Link href={`/projects/${t.project_id}/tasks?t=${t.id}`} className="no-underline text-navy hover:text-navy flex items-center gap-3 min-h-11">
                        <span
                          className={`min-w-[64px] text-center rounded-[10px] px-2 py-1.5 text-[12.5px] font-semibold ${
                            t.due_on === today ? "bg-orange text-navy" : "bg-[#e8eef8]"
                          }`}
                        >
                          {t.due_on === today ? "اليوم" : dueText(t.due_on, today)}
                        </span>
                        <span className="flex-1 min-w-0 flex flex-col">
                          <span className="text-[14px] font-semibold">{t.title}</span>
                          <span className="text-[12.5px] text-muted">{t.project?.name}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>
                <Icon name="projects" size={24} className="text-blue" />
                المشاريع القائمة
              </CardTitle>
              <ButtonLink href="/projects" variant="link">كل المشاريع</ButtonLink>
            </div>
            {active.length === 0 ? (
              <Caption>لا مشاريع قائمة ضمن صلاحياتك.</Caption>
            ) : (
              <ul className="m-0 p-0 list-none flex flex-col">
                {active.map((p) => {
                  const pct = readiness(p.id, p.current_phase);
                  return (
                    <li key={p.id} className="border-t border-line first:border-t-0">
                      <Link href={`/projects/${p.id}`} className="no-underline text-navy hover:text-navy grid grid-cols-1 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 items-center py-3">
                        <span className="flex flex-col min-w-0">
                          <span className="font-semibold text-[15px]">{p.name}</span>
                          <span className="text-[13px] text-muted">
                            {STAGE_LABEL[p.stage_level]} · {SECTION_LABEL[p.section]} · {p.leader?.full_name ?? "بلا قائد"}
                          </span>
                        </span>
                        <span className="flex flex-col gap-1 min-w-0">
                          <span className="text-[13px]">
                            {p.current_phase}. {PHASE_NAMES[p.current_phase - 1]}
                            {pct !== null && <span className="text-muted"> · جاهزية {pct}٪</span>}
                          </span>
                          <span className="h-1.5 rounded-full bg-[#e8eef8] overflow-hidden" aria-hidden>
                            <span className="block h-full rounded-full bg-blue" style={{ width: `${pct ?? 0}%` }} />
                          </span>
                        </span>
                        <span>
                          <Badge tone={TEAM_STATUS_TONE[p.team_status]}>الفريق: {TEAM_STATUS_LABEL[p.team_status]}</Badge>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      )}
    </PageBody>
  );
}
