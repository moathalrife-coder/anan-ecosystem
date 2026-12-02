"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Section, Surface } from "@/components/ui/Section";
import { FormError } from "@/components/settings/form";
import { formatDate } from "@/lib/format";
import { committeeOf, type Committee } from "@/lib/team";
import {
  D_STATE, KIND_LABEL, M_STATE, dateParts, decisionState, meetingState, timeOf, type DState, type TeamMeeting,
} from "@/lib/meetings";
import { MeetingForm, MeetingView, DecisionDialog, RecDialog } from "./MeetingDialogs";
import { EmptyState } from "@/components/ui/EmptyState";

export type TeamPerson = { id: string; name: string; committees: Committee[]; head: boolean; role: string };
export type ProgramMeeting = { id: string; label: string; date: string };
export type Ctx = {
  projectId: string;
  projectName: string;
  people: TeamPerson[];
  stageLeaderId: string | null;
  leaderId: string | null;
  committees: Committee[];
  program: ProgramMeeting[];
  canEdit: boolean;
  canReopen: boolean;
  headOf: Committee[];
  today: string;
  now: string;
  pending: boolean;
  error: string | null;
  run: (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => void;
  close: () => void;
  canManage: (m: Pick<TeamMeeting, "committee">) => boolean;
};

type Dlg = { k: "new" } | { k: "edit"; id: string } | { k: "view"; id: string } | { k: "dec"; id: string } | { k: "rec"; id: string } | null;
type Sec = "meetings" | "decisions" | "recs";

export function MeetingsBoard(props: Omit<Ctx, "pending" | "error" | "run" | "close" | "canManage"> & { meetings: TeamMeeting[]; openId: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dlg, setDlg] = useState<Dlg>(props.openId && props.meetings.some((m) => m.id === props.openId) ? { k: "view", id: props.openId } : null);
  const [sec, setSec] = useState<Sec>("meetings");
  const [df, setDf] = useState<DState | null>(null);
  const close = () => { setDlg(null); setError(null); };
  const run: Ctx["run"] = (fn, after) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      if (after) after(); else close();
      router.refresh();
    });
  const canManage = (m: Pick<TeamMeeting, "committee">) => props.canEdit || (!!m.committee && props.headOf.includes(m.committee));
  const ctx: Ctx = { ...props, pending, error, run, close, canManage };
  const canCreate = props.canEdit || props.headOf.length > 0;

  const t = new Date(props.now);
  const list = props.meetings.filter((m) => m.status !== "cancelled");
  const st = (m: TeamMeeting) => meetingState(m, t);
  const upcoming = list.filter((m) => ["upcoming", "today"].includes(st(m))).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const past = list.filter((m) => !["upcoming", "today"].includes(st(m)));
  const decisions = useMemo(() => props.meetings.flatMap((m) => m.items.filter((i) => i.kind === "decision").map((i) => ({ i, m }))), [props.meetings]);
  const recs = props.meetings.flatMap((m) => m.items.filter((i) => i.kind === "recommendation").map((i) => ({ i, m })));
  const dst = (x: (typeof decisions)[number]) => decisionState(x.i.task, props.today);
  const late = decisions.filter((x) => dst(x) === "late").length;
  const missing = list.filter((m) => st(m) === "missing").length;

  const kpis: [string, number, string][] = [
    ["اجتماعات قادمة", upcoming.length, upcoming[0] ? `الأقرب ${formatDate(upcoming[0].starts_at)}` : "لا اجتماعات مجدولة"],
    ["قرارات مفتوحة", decisions.filter((x) => dst(x) === "open").length, "تحولت إلى مهام"],
    ["قرارات متأخرة", late, late ? "تحتاج متابعة" : "لا تأخير"],
    ["محاضر ناقصة", missing, missing ? "اجتماعات انعقدت بلا محضر" : "كل المحاضر مغلقة"],
  ];
  const secs: [Sec, string, number][] = [["meetings", "الاجتماعات", 0], ["decisions", "القرارات", late], ["recs", "التوصيات", 0]];
  const find = (id: string) => props.meetings.find((m) => m.id === id);

  const row = (m: TeamMeeting) => {
    const s = st(m);
    const dp = dateParts(m.starts_at);
    const soon = s === "upcoming" || s === "today";
    return (
      <li key={m.id} className="border-t border-line first:border-t-0">
        <button type="button" onClick={() => setDlg({ k: "view", id: m.id })}
          className="w-full min-h-16 py-2 flex items-center gap-3 text-start bg-transparent cursor-pointer text-navy rounded-[12px] hover:bg-soft px-1">
          <span className={`w-14 h-14 rounded-[12px] flex-none flex flex-col items-center justify-center ${soon ? "bg-navy text-white" : "bg-page text-muted"}`}>
            <span className="font-display font-semibold text-[18px] leading-6">{dp.day}</span>
            <span className="text-[11px]">{dp.mon}</span>
          </span>
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="text-[15px] font-semibold break-words">{m.title}</span>
            <span className="text-[13px] text-muted break-words">
              {[timeOf(m.starts_at), m.kind === "committee" ? committeeOf(m.committee) : KIND_LABEL[m.kind], m.remote ? "عن بعد" : "حضوري",
                `${m.invitees.length}\u00a0مدعوين`].join(" · ")}
            </span>
          </span>
          <Badge tone={M_STATE[s].tone}>{M_STATE[s].label}</Badge>
        </button>
      </li>
    );
  };

  const dRows = decisions.filter((x) => df === null || dst(x) === df || (df === "open" && dst(x) === "review"));

  return (
    <Section order={0} title="الاجتماعات والقرارات" lead="المواعيد والمحاضر، والقرارات التي تتحول لمهام، والتوصيات للمشاريع القادمة."
      action={canCreate ? <Button onClick={() => setDlg({ k: "new" })}><Icon name="plus" size={16} />اجتماع جديد</Button> : undefined}>
      {!dlg && <FormError error={error} />}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {kpis.map(([l, v, s]) => (
          <div key={l} className="rounded-[12px] p-3 bg-surface shadow-[var(--shadow-card)] flex flex-col gap-0.5">
            <span className="text-[13px] text-muted">{l}</span>
            <span className="font-display font-semibold text-[20px]">{v}</span>
            <span className="text-[13px] text-muted">{s}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 sm:flex gap-1 p-1 rounded-[16px] bg-page sm:self-start" role="tablist">
        {secs.map(([k, l, n]) => (
          <button key={k} type="button" role="tab" aria-selected={sec === k} onClick={() => setSec(k)}
            className={`inline-flex items-center justify-center gap-2 min-h-10 px-2 sm:px-3.5 rounded-[12px] text-[14px] whitespace-nowrap cursor-pointer ${sec === k ? "bg-surface text-navy font-semibold shadow-[var(--shadow-card)]" : "bg-transparent text-muted"}`}>
            {l}
            {n ? <span className="min-w-6 h-6 px-1.5 rounded-full text-[12px] inline-flex items-center justify-center bg-orange text-on-accent">{n}</span> : null}
          </button>
        ))}
      </div>

      {sec === "meetings" && (
        list.length === 0 ? (
          <Surface className="py-5">
            <EmptyState title="ما اجتمع الفريق بعد.">{canCreate ? "أنشئ أول اجتماع، ويصل المدعوين إشعار." : "أول ما يُنشأ اجتماع بتلقاه هنا."}</EmptyState>
          </Surface>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {([["القادمة", upcoming], ["السابقة", past]] as [string, TeamMeeting[]][]).map(([l, xs]) => (
              <Surface key={l} className="py-3">
                <h3 className="m-0 mb-1 font-display text-[16px] font-semibold flex items-center gap-2 min-h-10">
                  <Icon name={l === "القادمة" ? "calendar" : "archive"} size={20} className="text-blue" />{l}
                  <span className="text-[13px] text-muted font-normal">{xs.length || ""}</span>
                </h3>
                {xs.length ? <ul className="m-0 p-0 list-none flex flex-col">{xs.map(row)}</ul>
                  : <p className="m-0 py-2 text-[14px] text-muted">{l === "القادمة" ? "لا اجتماعات قادمة." : "لا اجتماعات سابقة."}</p>}
              </Surface>
            ))}
          </div>
        )
      )}

      {sec === "decisions" && (
        <>
          <div className="flex gap-2 overflow-x-auto [&>button]:flex-none [&>button]:whitespace-nowrap">
            <Pill on={df === null} onClick={() => setDf(null)}>الكل</Pill>
            {(["open", "late", "done"] as DState[]).map((k) => <Pill key={k} on={df === k} onClick={() => setDf(df === k ? null : k)}>{D_STATE[k].label}</Pill>)}
          </div>
          <Surface className="py-1">
            {dRows.length === 0 ? <p className="m-0 py-5 text-center text-[15px] text-muted">{decisions.length ? "لا قرارات بهذا الفلتر." : "لا قرارات بعد. القرارات تُضاف من محضر الاجتماع."}</p> : (
              <ul className="m-0 p-0 list-none flex flex-col">
                {dRows.map(({ i, m }) => {
                  const s = dst({ i, m });
                  return (
                    <li key={i.id} className="border-t border-line first:border-t-0">
                      <button type="button" onClick={() => setDlg({ k: "dec", id: i.id })}
                        className="w-full min-h-16 py-2 flex items-center gap-3 text-start bg-transparent cursor-pointer text-navy rounded-[12px] hover:bg-soft px-1">
                        <Icon name="flag" size={20} className="text-blue flex-none" />
                        <span className="flex-1 min-w-0 flex flex-col">
                          <span className="text-[15px] font-semibold break-words">{i.body}</span>
                          <span className="text-[13px] text-muted break-words">
                            {[m.title, i.task?.assignee, i.task?.due_on ? formatDate(i.task.due_on) : null].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <Badge tone={D_STATE[s].tone}>{D_STATE[s].label}</Badge>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Surface>
        </>
      )}

      {sec === "recs" && (
        <Surface className="py-1">
          {recs.length === 0 ? <p className="m-0 py-5 text-center text-[15px] text-muted">لا توصيات بعد. التوصية درس للمشاريع القادمة، وتُنقل لقاعدة المعرفة.</p> : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {recs.map(({ i, m }) => (
                <li key={i.id} className="border-t border-line first:border-t-0">
                  <button type="button" onClick={() => setDlg({ k: "rec", id: i.id })}
                    className="w-full min-h-16 py-2 flex items-center gap-3 text-start bg-transparent cursor-pointer text-navy rounded-[12px] hover:bg-soft px-1">
                    <Icon name="idea" size={20} className="text-orange flex-none" />
                    <span className="flex-1 min-w-0 flex flex-col">
                      <span className="text-[15px] font-semibold break-words">{i.body}</span>
                      <span className="text-[13px] text-muted break-words">من {m.title}{i.to_knowledge ? " · تُنقل للمعرفة" : " · مسودة"}</span>
                    </span>
                    <Badge tone={i.category ? "success" : "neutral"}>{i.category ?? "غير مصنّفة"}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Surface>
      )}

      {dlg?.k === "new" && <MeetingForm c={ctx} m={null} />}
      {dlg?.k === "edit" && find(dlg.id) && <MeetingForm c={ctx} m={find(dlg.id)!} onBack={() => setDlg({ k: "view", id: dlg.id })} />}
      {dlg?.k === "view" && find(dlg.id) && (
        <MeetingView c={ctx} m={find(dlg.id)!} state={st(find(dlg.id)!)} onEdit={() => setDlg({ k: "edit", id: dlg.id })} />
      )}
      {dlg?.k === "dec" && (() => {
        const x = decisions.find((d) => d.i.id === dlg.id);
        return x ? <DecisionDialog c={ctx} item={x.i} meeting={x.m} /> : null;
      })()}
      {dlg?.k === "rec" && (() => {
        const x = recs.find((d) => d.i.id === dlg.id);
        return x ? <RecDialog c={ctx} item={x.i} meeting={x.m} /> : null;
      })()}
    </Section>
  );
}
