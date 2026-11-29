import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getProposal, listProjectTypes } from "@/lib/data/proposals";
import { canDecideStep, DECISION_LABEL, PART_LABEL, STATUS_LABEL, STATUS_TONE, STEP_LABEL, type ProposalStep } from "@/lib/proposals";
import { SECTION_LABEL, STAGE_LABEL } from "@/lib/roles";
import { formatDate, formatDateTime } from "@/lib/format";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { ButtonLink } from "@/components/ui/Button";
import { ProposalForm } from "@/components/proposals/ProposalForm";
import { ProposalSheet } from "@/components/proposals/ProposalSheet";
import { CommissionPanel } from "@/components/proposals/ReviewPanel";
import { ChainPath, type StepInfo } from "@/components/proposals/ChainPath";
import { getRules } from "@/lib/data/approvals";
import { ruleFor } from "@/lib/approvals";

export const metadata: Metadata = { title: "مقترح مشروع" };

export default async function ProposalPage({ params }: PageProps<"/projects/proposals/[pid]">) {
  const { pid } = await params;
  const user = await getCurrentUser();
  const [found, rules] = await Promise.all([getProposal(pid), getRules()]);
  const skipTop = ruleFor(rules, "proposal_chain", null) === "skip_top";
  if (!found) notFound();
  const { proposal: p, approvals, names } = found;
  const supabase = await createClient();

  const paths = p.attachments.map((a) => a.path);
  const signed = paths.length ? (await supabase.storage.from("project-files").createSignedUrls(paths, 3600)).data ?? [] : [];
  const attachments = p.attachments.map((a, i) => ({ ...a, url: signed[i]?.signedUrl ?? undefined }));

  const isAuthor = p.author_id === user.id;
  const editable = isAuthor && (p.status === "draft" || p.status === "returned");
  const lastReturn = [...approvals].reverse().find((a) => a.decision === "return");

  if (editable) {
    const types = (await listProjectTypes()).filter((t) => t.active || t.id === p.type_id);
    return (
      <PageBody>
        <TitleTile
          crumb="المشاريع / مقترح"
          title={p.name}
          meta={<Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>}
        />
        <ProposalForm
          skipTop={skipTop}
          types={types}
          assignments={user.assignments}
          initial={{ ...p, attachments }}
          returnNotes={
            p.status === "returned" && lastReturn
              ? { card: lastReturn.card_note, budget: lastReturn.budget_note, by: STEP_LABEL[lastReturn.step as ProposalStep] }
              : undefined
          }
        />
      </PageBody>
    );
  }

  // سجل الخطوات للمسار
  const done: Partial<Record<ProposalStep | "author", StepInfo>> = {};
  for (const a of approvals) {
    const key = (a.step === "author" ? "author" : a.step) as ProposalStep | "author";
    done[key] = { label: DECISION_LABEL[a.decision] ?? a.decision, date: formatDate(a.at) };
  }
  const firstStep = (approvals.find((a) => a.decision === "submit") && approvals.find((a) => a.step !== "author")?.step) as ProposalStep | undefined;
  const chainFirst: ProposalStep = firstStep ?? p.step ?? "stage_leader";

  const decideStep =
    p.status === "submitted" && p.step && p.step !== "commission" && canDecideStep(user.assignments, p.step, p.section, p.stage_level)
      ? p.step
      : null;
  const canCommission = p.status === "submitted" && p.step === "commission" && canDecideStep(user.assignments, "commission", p.section, p.stage_level);

  let leaders: { id: string; name: string }[] = [];
  if (canCommission) {
    const { data } = await supabase
      .from("user_roles")
      .select("user_id, section, profile:profiles!user_roles_user_id_fkey(full_name, status)")
      .eq("role", "project_leader");
    leaders = (data ?? [])
      .filter((r) => (r.section === null || r.section === p.section) && (r.profile as unknown as { status: string })?.status === "active")
      .map((r) => ({ id: r.user_id as string, name: (r.profile as unknown as { full_name: string }).full_name }));
    leaders = leaders.filter((l, i) => leaders.findIndex((x) => x.id === l.id) === i);
  }

  const notes = approvals.filter((a) => a.step !== "author" && (a.card_note || a.budget_note || a.note));
  const type = p.type?.name ?? "—";
  const side = (
    <>
      <Card>
        <CardTitle className="text-[16px]!">مسار الاعتماد</CardTitle>
        <ChainPath skipTop={skipTop} first={chainFirst} current={p.status === "commissioned" ? "commission" : p.step} status={p.status} done={done} authorLabel={`المقترِح: ${p.author?.full_name ?? ""}`} />
      </Card>
      {notes.length > 0 && (
        <Card>
          <CardTitle className="text-[16px]!">ملاحظات الخطوات</CardTitle>
          <ul className="m-0 p-0 list-none flex flex-col">
            {notes.map((a) => (
              <li key={a.id} className="py-2.5 border-t border-line first:border-t-0 flex flex-col gap-1 text-[14px]">
                <span className="font-semibold">
                  {STEP_LABEL[a.step as ProposalStep] ?? a.step} · {(a.actor_id && names[a.actor_id]) || ""} · {DECISION_LABEL[a.decision]}
                </span>
                <span className="text-[13px] text-muted">{formatDateTime(a.at)}</span>
                {a.card_note && <span>البطاقة ({PART_LABEL[a.card_decision ?? "ok"]}): {a.card_note}</span>}
                {a.budget_note && <span>الميزانية ({PART_LABEL[a.budget_decision ?? "ok"]}): {a.budget_note}</span>}
                {a.note && <span>{a.note}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {p.status === "commissioned" && p.project_id && (
        <Card>
          <CardTitle className="text-[16px]!">
            <Icon name="success" size={22} className="text-[#0d7a63]" />
            عُمّد المشروع
          </CardTitle>
          <ButtonLink href={`/projects/${p.project_id}`}>فتح مساحة المشروع</ButtonLink>
        </Card>
      )}
      {p.status === "rejected" && (
        <Card>
          <Caption>رُفض هذا المقترح. يمكن كتابة مقترح جديد معدّل.</Caption>
          <ButtonLink href="/projects/proposals/new" variant="ghost">مقترح جديد</ButtonLink>
        </Card>
      )}
    </>
  );

  return (
    <PageBody>
      <TitleTile
        crumb={
          <>
            <Link href="/projects" className="text-inherit">المشاريع</Link> / مقترح · رفعه {p.author?.full_name ?? ""}
            {p.submitted_at ? ` · ${formatDate(p.submitted_at)}` : ""}
          </>
        }
        title={p.name}
        meta={
          <>
            <Badge tone={STATUS_TONE[p.status]}>
              {p.status === "submitted" && p.step ? (decideStep || canCommission ? "بانتظار قرارك" : `عند ${STEP_LABEL[p.step]}`) : STATUS_LABEL[p.status]}
            </Badge>
            <span>{STAGE_LABEL[p.stage_level]} · {SECTION_LABEL[p.section]}</span>
          </>
        }
      />
      {canCommission && <CommissionPanel id={p.id} leaders={leaders} />}
      <ProposalSheet
        decideStep={decideStep}
        side={side}
        data={{
          id: p.id,
          typeName: type,
          stageLabel: `${STAGE_LABEL[p.stage_level]} · ${SECTION_LABEL[p.section]}`,
          period: p.starts_on && p.ends_on ? `${formatDate(p.starts_on)} – ${formatDate(p.ends_on)}` : "—",
          meetings: p.meetings_count != null ? String(p.meetings_count) : "—",
          target: p.target_count != null ? `${p.target_count} مشاركاً` : "—",
          weekly: p.weekly_assignments,
          idea: p.idea ?? "—",
          goals: p.goals ?? "—",
          budget: p.budget,
          attachments,
        }}
      />
    </PageBody>
  );
}
