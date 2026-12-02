"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Modal } from "@/components/ui/Modal";
import { Section, Surface } from "@/components/ui/Section";
import { Field, FormError, Textarea } from "@/components/settings/form";
import { formatDate } from "@/lib/format";
import { STAGE_LABEL, type StageLevel } from "@/lib/roles";
import { KIND_ICON, MEDIA_KINDS, M_STATE, ago, byKind, cells, summary, type MState } from "@/lib/media";
import type { HubProject } from "@/lib/data/media";
import { remindMedia } from "@/app/(app)/projects/[id]/media/actions";
import { EmptyState } from "@/components/ui/EmptyState";

type Row = HubProject & ReturnType<typeof summary> & { cs: ReturnType<typeof cells> };
const FILTERS: (MState | null)[] = [null, "late", "ongoing", "complete"];

export function MediaHub({ projects, today, canRemind }: { projects: HubProject[]; today: string; canRemind: string[] }) {
  const [f, setF] = useState<MState | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [remind, setRemind] = useState(false);

  const rows: Row[] = useMemo(() => projects.map((p) => {
    const cs = cells(p.reqs, p.meetings, p.items, today);
    return { ...p, cs, ...summary(cs) };
  }), [projects, today]);
  const all = rows.flatMap((r) => r.cs);
  const tot = summary(all);
  const kinds = byKind(all);
  const late = rows.filter((r) => r.state === "late");
  const shown = rows.filter((r) => !f || r.state === f);
  const cur = rows.find((r) => r.id === open) ?? null;

  const kpis: [string, string][] = [
    ["المشاريع", String(rows.length)],
    ["المطلوب", String(tot.req)],
    ["المرفوع", String(tot.done)],
    ["الإنجاز", `${tot.pct}%`],
  ];

  if (rows.length === 0) {
    return <Surface className="py-5"><EmptyState title="ما فيه مشاريع جارية تخصّك الآن.">أول ما يبدأ مشروع وأنت في فريقه، بتلقى مواده هنا.</EmptyState></Surface>;
  }

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {kpis.map(([l, v]) => (
          <div key={l} className="rounded-[12px] p-3 bg-surface shadow-[var(--shadow-card)] flex flex-col gap-0.5">
            <span className="text-[13px] text-muted">{l}</span>
            <span className="font-display font-semibold text-[32px] leading-10">{v}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-6 items-start">
        <Section order={1} title="المشاريع">
          <div className="flex gap-2 overflow-x-auto [&>button]:flex-none [&>button]:whitespace-nowrap">
            {FILTERS.map((k) => (
              <Pill key={k ?? "all"} on={f === k} onClick={() => setF(k)}>
                {k ? M_STATE[k].label : "الكل"} {k ? rows.filter((r) => r.state === k).length : rows.length}
              </Pill>
            ))}
          </div>
          <Surface className="py-1">
            {shown.length === 0 ? <p className="m-0 py-5 text-center text-[15px] text-muted">لا مشاريع بهذا الفلتر.</p> : (
              <ul className="m-0 p-0 list-none flex flex-col">
                {shown.map((r) => (
                  <li key={r.id} className="border-t border-line first:border-t-0">
                    <button type="button" onClick={() => setOpen(r.id)}
                      className="w-full min-h-16 py-3 px-1 flex flex-wrap items-center gap-x-3 gap-y-2 text-start bg-transparent cursor-pointer text-navy rounded-[12px] hover:bg-soft">
                      <span className="flex-1 min-w-[180px] flex flex-col">
                        <span className="text-[15px] font-semibold">{r.name}</span>
                        <span className="text-[13px] text-muted">
                          {[STAGE_LABEL[r.stage_level as StageLevel], r.leader, `آخر رفع ${ago(r.last, today)}`].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="w-[140px] flex flex-col gap-1">
                        <span className="text-[13px] text-muted">{r.req ? `${r.done} من ${r.req} · ${r.pct}%` : "لا متطلبات معتمدة"}</span>
                        <span className="h-2 rounded-full bg-page overflow-hidden" aria-hidden>
                          <span className="block h-full rounded-full" style={{ width: `${r.pct}%`, background: r.state === "late" ? "var(--color-danger)" : r.state === "complete" ? "var(--color-success)" : "var(--color-blue)" }} />
                        </span>
                      </span>
                      <Badge tone={M_STATE[r.state].tone}>{M_STATE[r.state].label}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Surface>
        </Section>

        <div className="flex flex-col gap-6">
          {late.length > 0 && (
            <Section order={2} title="تحتاج متابعة">
              <Surface className="py-1">
                <ul className="m-0 p-0 list-none flex flex-col">
                  {late.map((r) => (
                    <li key={r.id} className="border-t border-line first:border-t-0">
                      <button type="button" onClick={() => setOpen(r.id)}
                        className="w-full min-h-14 py-2 px-1 flex items-center gap-3 text-start bg-transparent cursor-pointer text-navy rounded-[12px] hover:bg-soft">
                        <Icon name="warning" size={20} className="text-danger flex-none" />
                        <span className="flex-1 min-w-0 flex flex-col">
                          <span className="text-[15px] font-semibold">{r.name}</span>
                          <span className="text-[13px] text-muted">{r.pct}% · آخر رفع {ago(r.last, today)}{r.leader ? ` · ${r.leader}` : ""}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Surface>
            </Section>
          )}
          {kinds.length > 0 && (
            <Section order={3} title="حسب نوع المادة">
              <Surface className="py-4 flex flex-col gap-3">
                {kinds.map((k) => (
                  <div key={k.kind} className="flex flex-col gap-1">
                    <span className="flex items-center justify-between gap-2 text-[14px]">
                      <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name={KIND_ICON[k.kind]} size={16} className="text-muted" />{k.kind}</span>
                      <span className="text-muted text-[13px]">{k.done} من {k.req}</span>
                    </span>
                    <span className="h-2 rounded-full bg-page overflow-hidden" aria-hidden>
                      <span className="block h-full rounded-full bg-blue" style={{ width: `${k.pct}%` }} />
                    </span>
                  </div>
                ))}
              </Surface>
            </Section>
          )}
        </div>
      </div>

      {cur && !remind && (
        <Modal open size="lg" onClose={() => setOpen(null)} title={cur.name}
          subtitle={[STAGE_LABEL[cur.stage_level as StageLevel], cur.leader].filter(Boolean).join(" · ")} icon="camera"
          footer={
            <>
              {canRemind.includes(cur.id) && cur.state !== "complete" && (
                <Button variant="ghost" onClick={() => setRemind(true)}><Icon name="bell" size={18} />تذكير المسؤول</Button>
              )}
              <Link href={`/projects/${cur.id}/media`} className="inline-flex items-center justify-center gap-2 rounded-[12px] font-semibold text-[14px] min-h-10 px-4 bg-blue text-white hover:text-white no-underline">
                صفحة الإعلامية في المشروع
              </Link>
            </>
          }>
          <div className="grid grid-cols-3 gap-2">
            {([["المطلوب", cur.req], ["المرفوع", cur.done], ["الإنجاز", `${cur.pct}%`]] as [string, string | number][]).map(([l, v]) => (
              <div key={l} className="rounded-[12px] p-3 bg-page flex flex-col">
                <span className="text-[13px] text-muted">{l}</span>
                <span className="font-display font-semibold text-[20px]">{v}</span>
              </div>
            ))}
          </div>
          {cur.req === 0 ? (
            <p className="m-0 text-[15px] text-muted">لم تُعتمد متطلبات الإعلام لهذا المشروع بعد.</p>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {cur.meetings.map((m) => {
                const mine = cur.cs.filter((c) => c.meeting?.id === m.id);
                if (!mine.length) return null;
                const late = mine.some((c) => c.due && c.have < c.need);
                return (
                  <li key={m.id} className="border-t border-line first:border-t-0 py-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span className="min-w-[110px] flex flex-col">
                      <span className="text-[15px] font-semibold">اللقاء {m.n}</span>
                      <span className="text-[13px] text-muted">{formatDate(m.meeting_date)}</span>
                    </span>
                    <span className="flex-1 min-w-[180px] flex flex-wrap gap-1.5">
                      {MEDIA_KINDS.map((k) => {
                        const x = mine.filter((c) => c.req.kind === k);
                        if (!x.length) return null;
                        const need = x.reduce((n, c) => n + c.need, 0), have = x.reduce((n, c) => n + c.have, 0);
                        return (
                          <span key={k} className={`inline-flex items-center gap-1 min-h-7 px-2 rounded-full text-[13px] ${have >= need ? "bg-success-bg text-success" : have ? "bg-warning-bg text-warning" : "bg-page text-muted"}`}>
                            <Icon name={KIND_ICON[k]} size={14} />{k} {have}/{need}
                          </span>
                        );
                      })}
                    </span>
                    {late && <Badge tone="danger">متأخر</Badge>}
                  </li>
                );
              })}
            </ul>
          )}
        </Modal>
      )}

      {cur && remind && <RemindDialog project={cur} onClose={() => setRemind(false)} />}
    </>
  );
}

function RemindDialog({ project, onClose }: { project: Row; onClose: () => void }) {
  const [to, setTo] = useState<"head" | "leader" | "both">("head");
  const [body, setBody] = useState(`السلام عليكم، مواد ${project.name} المرفوعة ${project.pct}% من المطلوب. نأمل رفع الباقي قبل اللقاء القادم.`);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal open onClose={onClose} title="تذكير" subtitle={project.name} icon="bell"
      footer={sent !== null ? <Button onClick={onClose}>تم</Button> : (
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={pending} onClick={() => start(async () => {
            setError(null);
            const r = await remindMedia(project.id, to, body);
            if (r.ok) setSent(r.data ?? 0); else setError(r.error);
          })}>{pending ? "جارٍ الإرسال…" : "إرسال"}</Button>
        </>
      )}>
      {sent !== null ? (
        <p role="status" className="m-0 rounded-[12px] bg-success-bg text-success px-3.5 py-3 text-[15px]">وصل التذكير إشعاراً في المنظومة.</p>
      ) : (
        <>
          <FormError error={error} />
          <div role="group" aria-label="إلى" className="flex flex-col gap-1.5">
            <span className="text-[14px] font-semibold">إلى</span>
            <div className="flex flex-wrap gap-2">
              <Pill on={to === "head"} onClick={() => setTo("head")}>مسؤول الإعلامية في المشروع</Pill>
              <Pill on={to === "leader"} onClick={() => setTo("leader")}>قائد المشروع</Pill>
              <Pill on={to === "both"} onClick={() => setTo("both")}>الاثنان</Pill>
            </div>
          </div>
          <Field label="الرسالة" hint="يصل إشعاراً داخل المنظومة.">
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={500} />
          </Field>
        </>
      )}
    </Modal>
  );
}
