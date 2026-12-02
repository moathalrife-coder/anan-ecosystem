import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listProjects } from "@/lib/data/projects";
import { listProposals } from "@/lib/data/proposals";
import { listTasks } from "@/lib/data/tasks";
import { invoiceInbox, moneyInbox } from "@/lib/data/finance";
import { canApproveInvoices, EMERGENCY_LINE } from "@/lib/finance";
import { getRules } from "@/lib/data/approvals";
import { canDecideMove, stageApprovesInvoices } from "@/lib/approvals";
import { formatSAR } from "@/lib/format";
import { canDecideAdvance, canDecideStep, WRITER_ROLES } from "@/lib/proposals";
import { canDecideTeam, COMMITTEE_LABEL, committeeOf, dueText, type Committee, riyadhToday, TEAM_STATUS_LABEL, TEAM_STATUS_TONE } from "@/lib/team";
import { PHASE_NAMES, ROLE_LABEL, SECTION_LABEL, STAGE_LABEL, describeAssignment, type IconName } from "@/lib/roles";
import { PageBody } from "@/components/pages/PageBody";
import { Caption } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { MoreList, Section, Surface } from "@/components/ui/Section";
import { PhaseTrack } from "@/components/ui/PhaseTrack";
import { CountUp } from "@/components/ui/CountUp";
import { SymbolArt } from "@/components/ui/SymbolArt";
import { EmptyState } from "@/components/ui/EmptyState";
import { FeatureCard } from "@/components/ui/FeatureCard";

export const metadata: Metadata = { title: "لوحتي" };

const STAT_ICON: IconName[] = ["flag", "hourglass", "warning", "projects"];

type InboxItem = { key: string; title: string; meta: string; icon: IconName; state: string; tone: "warning" | "info" | "danger" | "success"; href: string; action: string; group: number; at?: string | null };

export default async function HomePage() {
  const user = await getCurrentUser();
  const today = riyadhToday();
  const supabase = await createClient();
  const field = user.roles.some((r) => WRITER_ROLES.includes(r));

  const approver = canApproveInvoices(user);
  const rules = await getRules();
  const [projects, proposals, tasks, transitions, reqs, invoices, money, more] = await Promise.all([
    field || user.roles.includes("accountant") ? listProjects() : Promise.resolve([]),
    field ? listProposals() : Promise.resolve([]),
    field ? listTasks() : Promise.resolve([]),
    field ? supabase.from("phase_transitions").select("id, project_id, to_phase, created_at").eq("status", "pending") : Promise.resolve({ data: [] }),
    field ? supabase.from("project_requirements").select("project_id, phase, done_at, exception_note") : Promise.resolve({ data: [] }),
    invoiceInbox(user.id, approver || user.roles.includes("stage_leader")),
    moneyInbox(user.id),
    supabase.rpc("my_decisions"),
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
        group: 1,
        at: p.submitted_at,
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
        group: 2,
      }),
    );
  ((transitions.data ?? []) as { id: string; project_id: string; to_phase: number; created_at: string }[])
    .filter((t) => byId[t.project_id] && canDecideAdvance(user.assignments, byId[t.project_id], rules))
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
        group: 3,
        at: t.created_at,
      }),
    );
  tasks
    .filter((t) => t.status === "review" && t.reviewer_id === user.id)
    .forEach((t) =>
      inbox.push({
        key: `r${t.id}`,
        group: 4,
        at: t.created_at,
        title: `مخرج: ${t.title}`,
        meta: `${t.project?.name ?? ""} · ${t.assignee?.full_name ?? ""}`,
        icon: "checklist",
        state: "بانتظار مراجعتك",
        tone: "warning",
        href: `/projects/${t.project_id}/tasks?t=${t.id}`,
        action: "مراجعة",
      }),
    );
  money.transfers.forEach((t) =>
    inbox.push({
      key: `c${t.id}`,
      group: 3,
      at: t.created_at,
      title: `عهدة ${formatSAR(Number(t.amount))} من ${t.sender?.full_name ?? "الخزينة"}`,
      meta: t.project_id ? byId[t.project_id]?.name ?? t.purpose : t.purpose,
      icon: "wallet",
      state: "بانتظار تأكيد استلامك",
      tone: "warning",
      href: t.project_id ? `/projects/${t.project_id}/budget` : "/finance",
      action: "تأكيد",
    }),
  );
  money.moves
    .filter((m) => {
      const p = byId[m.project_id];
      if (!p) return false;
      return canDecideMove(user.assignments, p, rules, m, m.from?.name === EMERGENCY_LINE, user.id);
    })
    .forEach((m) =>
      inbox.push({
        key: `v${m.id}`,
        group: 3,
        at: m.created_at,
        title: `مناقلة: ${m.from?.name ?? ""} ← ${m.to?.name ?? ""}`,
        meta: `${byId[m.project_id].name} · ${formatSAR(Number(m.amount))}`,
        icon: "coins",
        state: "بانتظار قرارك",
        tone: "warning",
        href: `/projects/${m.project_id}/budget`,
        action: "مراجعة",
      }),
    );
  // الفواتير: لمن يعتمدها دائماً، أو لقائد المرحلة في المشاريع التي تسمح له القاعدة فيها
  // فاتورتك يعتمدها المحاسب، فلا تظهر لك هنا إلا إن كنت المحاسب
  const accountant = user.roles.includes("accountant");
  const myInvoices = approver ? invoices.pending.filter((i) => accountant || i.created_by !== user.id)
    : invoices.pending.filter((i) => byId[i.project_id] && stageApprovesInvoices(user.assignments, byId[i.project_id], rules) && i.created_by !== user.id);
  if (myInvoices.length)
    inbox.push({
      key: "inv",
      group: 4,
      at: myInvoices[0].created_at,
      title: `${myInvoices.length} ${myInvoices.length === 1 ? "فاتورة" : "فواتير"} بانتظار الاعتماد`,
      meta: "طابور المالية عبر المشاريع",
      icon: "coins",
      state: "بانتظار قرارك",
      tone: "warning",
      href: "/finance",
      action: "مراجعة",
    });
  // ما تجمعه القاعدة: خطط اللجان، التعديلات، التقرير، الإغلاق، الاحتياجات، التصاميم، الاسترداد
  type More = { kind: string; project_id: string | null; project_name: string | null; title: string; meta: string | null; href: string; n: number; at: string | null };
  const MORE: Record<string, { icon: IconName; state: string; action: string; group: number }> = {
    plan: { icon: "checklist", state: "بانتظار اعتمادك", action: "مراجعة", group: 2 },
    change: { icon: "edit", state: "طلب تعديل", action: "مراجعة", group: 2 },
    report: { icon: "archive", state: "بانتظار اعتمادك", action: "مراجعة", group: 3 },
    close: { icon: "lock", state: "طلب إغلاق", action: "مراجعة", group: 3 },
    need: { icon: "package", state: "بانتظار المعالجة", action: "معالجة", group: 4 },
    stock: { icon: "package", state: "محجوز ينتظر التسليم", action: "تسليم", group: 4 },
    design: { icon: "image", state: "بانتظار اعتماد اللجنة", action: "مراجعة", group: 4 },
    design_vendor: { icon: "image", state: "بانتظارك", action: "فتح", group: 4 },
    reimburse: { icon: "coins", state: "لم تُصرف لأصحابها", action: "صرف", group: 4 },
  };
  ((more.data ?? []) as More[]).forEach((m, k) => {
    const d = MORE[m.kind];
    if (!d) return;
    const title =
      m.kind === "plan" ? `${m.n === 1 ? "جزء" : m.n === 2 ? "جزءان" : `${m.n} أجزاء`} من خطة ${COMMITTEE_LABEL[m.meta as Committee] ?? "لجنة"}`
      : m.kind === "reimburse" ? `${formatSAR(Number(m.meta))} لأصحاب فواتير دفعوها شخصياً`
      : m.n > 1 ? `${m.title} (${m.n})` : m.title;
    const meta = m.kind === "reimburse" ? `${m.n === 1 ? "فاتورة واحدة" : m.n === 2 ? "فاتورتان" : `${m.n} فواتير`}` : m.project_name ?? "";
    inbox.push({ key: `d${m.kind}${k}`, title, meta, icon: d.icon, state: d.state, tone: "warning", href: m.kind === "report" ? `${m.href}?s=report` : m.kind === "close" ? `${m.href}?s=close` : m.href, action: d.action, group: d.group, at: m.at });
  });
  const decisions = inbox.length;

  const mine = tasks.filter((t) => t.assignee_id === user.id && (t.status === "open" || t.status === "returned"));
  const late = mine.filter((t) => t.due_on && t.due_on < today);
  mine
    .filter((t) => t.status === "returned" || (t.due_on && t.due_on < today))
    .forEach((t) =>
      inbox.push({
        key: `m${t.id}`,
        group: 5,
        at: t.due_on,
        title: t.title,
        meta: `${t.project?.name ?? ""} · ${committeeOf(t.committee)}`,
        icon: "clock",
        state: t.status === "returned" ? "مُعادة للتعديل" : dueText(t.due_on, today),
        tone: "danger",
        href: `/projects/${t.project_id}/tasks?t=${t.id}`,
        action: "إنجاز",
      }),
    );

  invoices.returned.forEach((i) =>
    inbox.push({
      key: `iv${i.id}`,
      group: 5,
      at: i.decided_at,
      title: `فاتورة ${i.vendor} · ${formatSAR(Number(i.total))}`,
      meta: i.project_name,
      icon: "coins",
      state: "مُعادة للتصحيح",
      tone: "danger",
      href: `/projects/${i.project_id}/budget?inv=${i.id}`,
      action: "تصحيح",
    }),
  );

  // الترتيب: نوع الطلب أولاً (قرارك يوقف غيرك)، ثم الأقدم انتظاراً داخل النوع
  inbox.sort((a, b) => a.group - b.group || (a.at ?? "9999").localeCompare(b.at ?? "9999"));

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

  const stats: { label: string; v: number; href: string; hot?: boolean }[] = [
    { label: "تنتظر قرارك", v: decisions, href: "#now", hot: decisions > 0 },
    { label: "مهامي المتأخرة", v: late.length, href: "/tasks", hot: late.length > 0 },
    { label: "متأخرة في مشاريعك", v: lateAll, href: "/tasks" },
    { label: "مشاريع قائمة", v: active.length, href: "/projects" },
  ];
  const [first, ...rest] = inbox;
  const shown = rest.slice(0, 3);
  const hidden = rest.slice(3);

  const nowSection = (
    <>
          {/* ٢. وش المطلوب مني: أهم شيء كبير، والباقي تحته، والزائد مطويّ */}
    <Section id="now" order={1} num={1} title="المطلوب منك" lead={first ? "القرارات أولاً ثم مهامك المتأخرة. ابدأ بالأولى." : undefined}>
      {!first ? (
        <Surface className="py-5">
          <EmptyState title="صفحتك نظيفة، ما في شيء ينتظرك الآن.">
            أول ما يصلك قرار أو تتأخر مهمة بتلقاها هنا في أول الصفحة.
          </EmptyState>
        </Surface>
      ) : (
        <div className="flex flex-col gap-3">
          <FeatureCard href={first.href} icon={first.icon} state={first.state} tone={first.tone === "danger" || first.tone === "warning" ? "accent" : "calm"} title={first.title} meta={first.meta} action={first.action} />
          {shown.length > 0 && (
            <Surface>
              <ul className="m-0 p-0 list-none flex flex-col">
                {shown.map((i) => <InboxRow key={i.key} i={i} />)}
              </ul>
              <MoreList count={hidden.length}>
                <ul className="m-0 p-0 list-none flex flex-col">
                  {hidden.map((i) => <InboxRow key={i.key} i={i} />)}
                </ul>
              </MoreList>
            </Surface>
          )}
        </div>
      )}
    </Section>
    </>
  );

  // صفحات الأدوار التي ليس لها مشاريع ميدانية
  const links: { href: string; icon: IconName; title: string; meta: string }[] = [
    ...(accountant ? [
      { href: "/finance", icon: "wallet" as IconName, title: "المالية", meta: "طابور الفواتير، والعهد، والاسترداد عبر المشاريع." },
      { href: "/finance/reports/spend", icon: "chart" as IconName, title: "التقارير المالية", meta: "المصروف، ومقارنة المعتمد بالمصروف، والعهد المفتوحة." },
      { href: "/projects", icon: "projects" as IconName, title: "المشاريع", meta: "ميزانية كل مشروع وفواتيره." },
    ] : []),
    ...(user.roles.includes("warehouse_manager") ? [
      { href: "/needs", icon: "package" as IconName, title: "الاحتياجات والمستودع", meta: "المحجوز للتسليم، والأصناف والمتوفر." },
    ] : []),
    ...(user.roles.includes("design_vendor") ? [
      { href: "/needs", icon: "image" as IconName, title: "طلبات التصميم", meta: "الجديد، والنماذج، وما اعتُمد للطباعة." },
    ] : []),
  ];

  return (
    <PageBody gap="gap-8">
      {/* ١. وين وصلنا: شبكة بينتو («هوية عنان 2026»). الترحيب في خلية كبيرة، وكل رقم في خلية وحده،
          وخلية برتقالية واحدة فقط للأهم (ما ينتظر قرارك). */}
      <section aria-label="ملخص يومك" className="motion-rise grid grid-cols-2 sm:grid-cols-3 tabs:grid-cols-6 gap-3">
        <div className={`print-flat relative overflow-hidden rounded-[24px] p-6 sm:p-9 text-on-primary flex flex-col justify-center gap-3 col-span-2 sm:col-span-3 ${field ? "tabs:col-span-3 tabs:row-span-2" : "tabs:col-span-6"} bg-primary-deep shadow-[var(--shadow-card)]`}
          style={{ backgroundImage: "radial-gradient(70% 90% at 0% 100%, rgba(254,135,0,.28), transparent 60%), radial-gradient(90% 80% at 100% 0%, #2a4377, transparent 70%)" }}>
          <SymbolArt />
          <div className="relative flex flex-col gap-3 max-w-[560px] pe-16 sm:pe-28">
            {scope && (
              <span className="self-start inline-flex items-center min-h-7 px-3 rounded-full bg-white/10 text-on-navy-strong text-[13px] leading-5 font-medium">{scope}</span>
            )}
            <h1 className="m-0 font-display text-[30px] leading-[46px] sm:text-[40px] sm:leading-[60px] font-bold">
              أهلاً <span className="text-accent">{user.fullName}</span>
            </h1>
            <p className="m-0 text-[16px] leading-7 sm:text-[18px] sm:leading-8 text-on-navy-strong">{summary}</p>
            {field && (
              <div className="pt-1">
                <ButtonLink href="/projects/proposals/new" variant="onNavy" className="no-print">
                  <Icon name="plus" size={18} />
                  مقترح مشروع جديد
                </ButtonLink>
              </div>
            )}
          </div>
        </div>
        {field &&
          stats.map((s, i) => {
            const hero = i === 0; // الخلية البرتقالية الوحيدة
            return (
              <Link
                key={s.label}
                href={s.href}
                className={`motion-lift no-underline rounded-[24px] p-5 sm:p-6 flex flex-col justify-between gap-3 sm:gap-4 min-h-[112px] sm:min-h-[132px] min-w-0 shadow-[var(--shadow-card)] ${
                  hero
                    ? "col-span-2 sm:col-span-3 tabs:col-span-3 bg-accent text-on-accent hover:text-on-accent"
                    : `bg-card text-ink hover:text-ink ${i === 3 ? "col-span-2 sm:col-span-1" : ""}`
                }`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className={`text-[14px] leading-5 font-bold ${hero ? "" : "text-muted"}`}>{s.label}</span>
                  <span className={`w-10 h-10 rounded-full inline-flex items-center justify-center flex-none ${hero ? "bg-white/35" : "bg-surface-2 text-primary-soft"}`}>
                    <Icon name={STAT_ICON[i]} size={20} weight="duotone" />
                  </span>
                </span>
                <span className={`font-display font-bold tabular-nums ${hero ? "text-[44px] leading-[52px] sm:text-[52px] sm:leading-[60px]" : `text-[36px] leading-[44px] sm:text-[40px] sm:leading-[48px] ${s.hot ? "text-danger" : ""}`}`}>
                  <CountUp value={s.v} />
                </span>
              </Link>
            );
          })}
      </section>

      {!field ? (
        user.assignments.length === 0 ? (
          <Section title="لوحتك" order={1}>
            <Surface className="py-4"><Caption>لم يُسند لك دور بعد. تواصل مع مدير المشاريع.</Caption></Surface>
          </Section>
        ) : (
          <>
            {nowSection}
            {links.length > 0 && (
              <Section order={2} num={2} title="صفحاتك" lead="من هنا تصل لكل ما يخص دورك.">
                <Surface>
                  <ul className="m-0 p-0 list-none flex flex-col">
                    {links.map((l) => (
                      <li key={l.title} className="border-t border-line first:border-t-0">
                        <Link href={l.href} className="group no-underline text-ink hover:text-ink flex items-center gap-3 py-3.5 min-h-14 -mx-3 px-3 rounded-[16px] transition-colors hover:bg-soft">
                          <span className="w-10 h-10 rounded-full bg-surface-2 text-primary inline-flex items-center justify-center flex-none">
                            <Icon name={l.icon} size={18} />
                          </span>
                          <span className="flex-1 min-w-0 flex flex-col">
                            <span className="text-[15px] font-semibold">{l.title}</span>
                            <span className="text-[13px] text-muted">{l.meta}</span>
                          </span>
                          <Icon name="forward" size={16} className="text-blue transition-transform group-hover:-translate-x-1" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Surface>
              </Section>
            )}
          </>
        )
      ) : (
        <>
          {nowSection}

          {/* ٣. التفاصيل: المشاريع وأسبوعك */}
          <div className="flex flex-col tabs:flex-row gap-8 tabs:gap-6 items-start">
            <Section
              order={2}
              num={2}
              className="flex-1 w-full"
              title="مشاريعك"
              lead="وين وصل كل مشروع في رحلته."
              action={<ButtonLink href="/projects" variant="link">كل المشاريع</ButtonLink>}
            >
              {active.length === 0 ? (
                <Surface className="py-4"><Caption>لا مشاريع قائمة ضمن صلاحياتك.</Caption></Surface>
              ) : (
                <Surface>
                  <ul className="m-0 p-0 list-none flex flex-col">
                    {active.map((p) => (
                      <li key={p.id} className="border-t border-line first:border-t-0">
                        <Link href={`/projects/${p.id}`} className="no-underline text-ink hover:text-ink flex flex-col gap-3 py-4 -mx-3 px-3 rounded-[16px] transition-colors hover:bg-soft">
                          <span className="flex flex-wrap items-start justify-between gap-2">
                            <span className="flex flex-col min-w-0">
                              <span className="font-bold text-[16px] leading-7">{p.name}</span>
                              <span className="text-[13px] text-muted">
                                {STAGE_LABEL[p.stage_level]} · {SECTION_LABEL[p.section]} · {p.leader?.full_name ?? "بلا قائد"}
                              </span>
                            </span>
                            {p.team_status !== "approved" && <Badge tone={TEAM_STATUS_TONE[p.team_status]}>الفريق: {TEAM_STATUS_LABEL[p.team_status]}</Badge>}
                          </span>
                          <PhaseTrack phase={p.current_phase} readiness={readiness(p.id, p.current_phase)} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Surface>
              )}
            </Section>

            <Section order={3} num={3} className="w-full tabs:w-[340px] flex-none" title="أسبوعك" lead="مواعيد مهامك في الأيام السبعة القادمة.">
              <Surface>
                {agenda.length === 0 ? (
                  <Caption className="py-3">لا مواعيد على مهامك هذا الأسبوع.</Caption>
                ) : (
                  <ul className="m-0 p-0 list-none flex flex-col">
                    {agenda.map((t) => (
                      <li key={t.id} className="border-t border-line first:border-t-0">
                        <Link href={`/projects/${t.project_id}/tasks?t=${t.id}`} className="no-underline text-ink hover:text-ink flex items-center gap-3 min-h-14 py-2.5 -mx-3 px-3 rounded-[16px] transition-colors hover:bg-soft">
                          <span className={`min-w-[72px] text-center rounded-[12px] px-2 py-1.5 text-[13px] font-bold ${t.due_on === today ? "bg-accent text-on-accent" : "bg-surface-2 text-ink"}`}>
                            {t.due_on === today ? "اليوم" : dueText(t.due_on, today)}
                          </span>
                          <span className="flex-1 min-w-0 flex flex-col">
                            <span className="text-[15px] leading-6 font-semibold">{t.title}</span>
                            <span className="text-[13px] text-muted">{t.project?.name}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Surface>
            </Section>
          </div>
        </>
      )}
    </PageBody>
  );
}

function InboxRow({ i }: { i: InboxItem }) {
  return (
    <li className="border-t border-line first:border-t-0">
      <Link href={i.href} className="group no-underline text-ink hover:text-ink flex items-start gap-3 py-3.5 min-h-14 -mx-3 px-3 rounded-[16px] transition-colors hover:bg-soft">
        <span className="w-10 h-10 rounded-full bg-surface-2 text-primary inline-flex items-center justify-center flex-none">
          <Icon name={i.icon} size={18} />
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="font-semibold text-[15px] leading-6">{i.title}</span>
          <span className="text-[13px] text-muted">{i.meta}</span>
          <span className="self-start sm:hidden"><Badge tone={i.tone}>{i.state}</Badge></span>
        </span>
        <span className="hidden sm:inline-flex self-center"><Badge tone={i.tone}>{i.state}</Badge></span>
        <span className="self-center inline-flex items-center gap-1 text-[14px] font-semibold text-blue min-h-10">
          <span className="hidden sm:inline">{i.action}</span>
          <Icon name="forward" size={16} className="transition-transform group-hover:-translate-x-1" />
        </span>
      </Link>
    </li>
  );
}
