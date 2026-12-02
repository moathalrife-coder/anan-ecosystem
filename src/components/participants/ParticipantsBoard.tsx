"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { FormError, Input } from "@/components/settings/form";
import { ExportButton } from "@/components/export/ExportButton";
import { PrintHeader } from "@/components/export/PrintFrame";
import {
  DISCOUNT, GROUP_COLORS, PAY, REVIEW, SOURCE, countLabel, hasHealth, healthShort, isConfirmed,
  type PGroup, type Participant, type Pay,
} from "@/lib/participants";
import {
  applyGroups, deleteGroup, deleteParticipant, moveParticipant, resolveParticipant, restoreParticipant, saveGroup,
} from "@/app/(app)/projects/[id]/participants/actions";
import { AutoDialog, ExportDialog, GroupDialog, ImportDialog, PersonDialog, PersonForm, WithdrawDialog } from "./ParticipantDialogs";
import { EmptyState } from "@/components/ui/EmptyState";

/** من يرى ماذا (مرآة لصلاحيات القاعدة) */
export type View = "manage" | "full" | "group" | "food";

type Dlg =
  | { k: "person"; id: string } | { k: "form"; id: string | null } | { k: "withdraw"; id: string }
  | { k: "auto" } | { k: "group"; id: string | null } | { k: "import" } | { k: "export" } | null;

type Sec = "list" | "groups" | "health" | "review";

export function ParticipantsBoard({
  projectId, projectName, target, participants, groups, view, myGroups, people,
}: {
  projectId: string;
  projectName: string;
  target: number;
  participants: Participant[];
  groups: PGroup[];
  view: View;
  /** المجموعات التي يشرف عليها المستخدم */
  myGroups: string[];
  /** فريق المشروع (لاختيار مشرف المجموعة) */
  people: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [sec, setSec] = useState<Sec>("list");
  const [q, setQ] = useState("");
  const [pf, setPf] = useState<Pay | "withdrawn" | null>(null);
  const [moving, setMoving] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const manage = view === "manage";
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });
  const close = () => { setDlg(null); setError(null); };

  const review = participants.filter((p) => p.status === "review");
  const listed = participants.filter((p) => p.status !== "review");
  const active = listed.filter((p) => p.status === "active");
  const gName = (id: string | null) => groups.find((g) => g.id === id)?.name ?? "بلا مجموعة";
  const gColor = (id: string | null) => GROUP_COLORS[Math.max(0, groups.findIndex((g) => g.id === id)) % GROUP_COLORS.length];
  const canHealth = (p: Participant) => view === "manage" || view === "full" || (view === "group" && !!p.group_id && myGroups.includes(p.group_id));
  const confirmed = active.filter(isConfirmed).length;

  const t = q.trim();
  const rows = listed.filter((p) =>
    (!t || p.name.includes(t) || (p.guardian_phone ?? "").includes(t)) &&
    (pf === null ? true : pf === "withdrawn" ? p.status === "withdrawn" : p.status === "active" && p.pay === pf));

  const healthRows = view === "food" ? active.filter((p) => p.diet) : active.filter((p) => canHealth(p) && (hasHealth(p.health) || p.diet));
  const secs: [Sec, string, number | null][] = [
    ["list", "المشاركون", null],
    ["groups", "المجموعات", null],
    ["health", view === "food" ? "الاحتياجات الغذائية" : "الملف الصحي", null],
    ...(manage ? [["review", "المراجعة", review.length] as [Sec, string, number]] : []),
  ];
  const cur = (id: string) => participants.find((p) => p.id === id)!;
  const kpis: [string, string | number, string][] = [
    ["المسجلون", active.length, "من المتجر ويدوياً ومن الملفات"],
    ["المؤكدون", confirmed, target ? `من ${target} مستهدفاً` : "مدفوع أو منحة"],
    ["بانتظار الدفع", active.filter((p) => p.pay === "pending").length, "لم يؤكد بعد"],
    ["المجموعات", groups.length, groups.length ? `${Math.round(active.length / groups.length)} في كل مجموعة تقريباً` : "لم تُوزَّع بعد"],
  ];
  const scopeNote = manage ? "ترى كل المشاركين وتعدّل عليهم."
    : view === "full" ? "ترى كل المشاركين وملفاتهم الصحية، بلا تعديل."
      : view === "food" ? "ترى المشاركين والحاجات الغذائية فقط، بلا تعديل."
        : "ترى مشاركي مجموعتك فقط، بلا تعديل.";

  return (
    <Card>
      <PrintHeader title={`${projectName}: ${secs.find((s) => s[0] === sec)?.[1]}`} />
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <CardTitle>
          <Icon name="users" size={22} className="text-blue" />
          المشاركون والمجموعات
        </CardTitle>
        <div className="flex flex-wrap gap-2">
          {manage && <Button variant="ghost" onClick={() => setDlg({ k: "import" })}><Icon name="upload" size={16} />استيراد من ملف</Button>}
          {listed.length > 0 && <Button variant="ghost" onClick={() => setDlg({ k: "export" })}><Icon name="text" size={16} />ملف إكسل</Button>}
          {manage && <Button onClick={() => setDlg({ k: "form", id: null })}><Icon name="plus" size={16} />إضافة مشارك</Button>}
        </div>
      </div>
      <Caption className="no-print">{scopeNote} حين يُربط متجر زد يدخل كل تسجيل جديد هنا تلقائياً.</Caption>
      {!dlg && <FormError error={error} />}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {kpis.map(([l, v, s]) => (
          <div key={l} className="rounded-[12px] p-3 bg-page flex flex-col gap-0.5">
            <span className="text-[13px] text-muted">{l}</span>
            <span className="font-display font-semibold text-[20px]">{v}</span>
            <span className="text-[13px] text-muted">{s}</span>
          </div>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto no-print [&>button]:flex-none [&>button]:whitespace-nowrap" role="tablist">
        {secs.map(([k, l, n]) => (
          <button key={k} type="button" role="tab" aria-selected={sec === k} onClick={() => setSec(k)}
            className={`inline-flex items-center gap-2 min-h-10 px-3.5 rounded-[12px] text-[14px] cursor-pointer border ${sec === k ? "bg-navy text-white border-navy font-semibold" : "bg-surface text-navy border-line-strong"}`}>
            {l}
            {n ? <span className={`min-w-6 h-6 px-1.5 rounded-full text-[12px] inline-flex items-center justify-center ${sec === k ? "bg-white text-navy" : "bg-orange text-on-accent"}`}>{n}</span> : null}
          </button>
        ))}
        <span className="flex-1" />
        {listed.length > 0 && sec !== "review" && <ExportButton />}
      </div>

      {sec === "list" && (
        listed.length === 0 ? (
          <Empty>{manage ? "لا مشاركين بعد. أضف مشاركاً، أو استورد قائمة من ملف Excel." : "لا مشاركين في نطاقك بعد."}</Empty>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 no-print">
              {listed.length > 8 && (
                <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الجوال" aria-label="ابحث في المشاركين" className="flex-1 min-w-[180px]" />
              )}
              <div className="flex gap-2 overflow-x-auto [&>button]:flex-none [&>button]:whitespace-nowrap">
                <Pill on={pf === null} onClick={() => setPf(null)}>الكل</Pill>
                {(Object.keys(PAY) as Pay[]).map((k) => <Pill key={k} on={pf === k} onClick={() => setPf(pf === k ? null : k)}>{PAY[k].label}</Pill>)}
                {listed.some((p) => p.status === "withdrawn") && <Pill on={pf === "withdrawn"} onClick={() => setPf(pf === "withdrawn" ? null : "withdrawn")}>منسحب</Pill>}
              </div>
            </div>
            {rows.length === 0 ? <Empty>لا نتائج بهذا البحث.</Empty> : (
              <ul className="m-0 p-0 list-none flex flex-col">
                {rows.map((p) => {
                  const hs = view === "food" ? p.diet : canHealth(p) ? healthShort(p.health) || p.diet : null;
                  return (
                    <li key={p.id} className="border-t border-line first:border-t-0">
                      <button type="button" onClick={() => setDlg({ k: "person", id: p.id })}
                        className={`w-full min-h-14 py-2 flex items-center gap-3 text-start bg-transparent cursor-pointer text-navy rounded-[12px] hover:bg-soft px-1 ${p.status === "withdrawn" ? "opacity-60" : ""}`}>
                        <span className="w-9 h-9 rounded-full inline-flex items-center justify-center text-white text-[14px] font-semibold flex-none" style={{ background: p.status === "active" ? gColor(p.group_id) : "#8a94a6" }} aria-hidden>
                          {p.name.trim().charAt(0)}
                        </span>
                        <span className="flex-1 min-w-0 flex flex-col">
                          <span className="text-[15px] font-semibold break-words">{p.name}</span>
                          <span className="text-[13px] text-muted break-words">
                            {[p.age ? `${p.age} سنة` : null, p.status === "active" ? gName(p.group_id) : null, SOURCE[p.source], hs || null].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        {p.status === "withdrawn" ? <Badge>منسحب</Badge>
                          : <Badge tone={PAY[p.pay].tone}>{p.pay === "grant" && p.discount ? DISCOUNT[p.discount] : PAY[p.pay].label}</Badge>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )
      )}

      {sec === "groups" && (
        <>
          {manage && (
            <div className="flex flex-wrap items-center gap-2 no-print">
              <Button variant={moving ? "primary" : "ghost"} onClick={() => { setMoving(!moving); setSel(null); }} disabled={!groups.length || !active.length}>
                <Icon name={moving ? "check" : "users"} size={16} />{moving ? "إنهاء النقل" : "نقل مشاركين"}
              </Button>
              <Button variant="ghost" onClick={() => setDlg({ k: "auto" })} disabled={!active.length}><Icon name="idea" size={16} />توزيع تلقائي</Button>
              <Button variant="ghost" onClick={() => setDlg({ k: "group", id: null })}><Icon name="plus" size={16} />مجموعة</Button>
              {moving && <span className="text-[13px] text-muted basis-full">{sel ? "اختر المجموعة الجديدة." : "اضغط على مشارك، ثم على «نقله إلى» تحت المجموعة الجديدة."}</span>}
            </div>
          )}
          {groups.length === 0 ? (
            <Empty>{manage ? "لا مجموعات بعد. «توزيع تلقائي» يقسم المشاركين بضغطة، أو أضف مجموعة يدوياً." : "لم تُوزَّع المجموعات بعد."}</Empty>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {groups.filter((g) => view !== "group" || myGroups.includes(g.id)).map((g) => {
                const mem = active.filter((p) => p.group_id === g.id);
                const ages = mem.map((p) => p.age).filter((a): a is number => !!a);
                const selG = sel ? cur(sel).group_id : null;
                return (
                  <div key={g.id} className="rounded-[12px] border border-line p-3 flex flex-col gap-2 min-w-0">
                    <button type="button" onClick={() => setDlg({ k: "group", id: g.id })} className="flex items-start gap-2 bg-transparent text-start cursor-pointer text-navy p-0">
                      <span className="w-3 h-3 rounded-full mt-1.5 flex-none" style={{ background: gColor(g.id) }} aria-hidden />
                      <span className="flex-1 min-w-0 flex flex-col">
                        <span className="text-[15px] font-semibold">{g.name} <span className="text-muted font-normal text-[13px]">· {countLabel(mem.length)}</span></span>
                        <span className={`text-[13px] ${g.supervisor ? "text-muted" : "text-warning"}`}>
                          {g.supervisor ? `المشرف: ${g.supervisor}` : "بلا مشرف"}{ages.length ? ` · الأعمار من ${Math.min(...ages)} إلى ${Math.max(...ages)}` : ""}
                        </span>
                      </span>
                    </button>
                    {mem.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {mem.map((p) => (
                          <button key={p.id} type="button"
                            onClick={() => (moving ? setSel(sel === p.id ? null : p.id) : setDlg({ k: "person", id: p.id }))}
                            className={`min-h-9 px-2.5 rounded-full text-[13px] border cursor-pointer ${sel === p.id ? "bg-navy text-white border-navy" : "bg-page border-transparent text-navy"}`}>
                            {p.name}
                          </button>
                        ))}
                      </div>
                    )}
                    {moving && sel && selG !== g.id && (
                      <Button variant="ghost" disabled={pending} onClick={() => run(() => moveParticipant(projectId, sel, g.id), () => setSel(null))}>
                        <Icon name="down" size={16} />نقله إلى {g.name}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {manage && active.some((p) => !p.group_id) && groups.length > 0 && (
            <p className="m-0 text-[14px] text-warning">{countLabel(active.filter((p) => !p.group_id).length)} بلا مجموعة: افتح بطاقة كل واحد واختر مجموعته، أو أعد التوزيع.</p>
          )}
        </>
      )}

      {sec === "health" && (
        <>
          <Caption>
            {view === "food" ? "ترى الحاجة الغذائية فقط، بلا أي تفاصيل صحية أخرى، لتجهيز البدائل."
              : view === "group" ? "ترى الملف الصحي لمشاركي مجموعتك فقط."
                : "ترى الملف الصحي كاملاً لكل المشاركين، ومعك من فوقك (قائد المرحلة، مدير المشاريع، الإدارة العليا)."}
          </Caption>
          {healthRows.length === 0 ? <Empty>{view === "food" ? "لا حاجات غذائية مسجلة." : "لا ملاحظات صحية مسجلة."}</Empty> : (
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full border-collapse text-[14px] min-w-[560px] print:min-w-0">
                <thead>
                  <tr className="text-muted text-[13px] text-start border-b-2 border-navy">
                    {(view === "food" ? ["المشارك", "المجموعة", "الحاجة الغذائية"] : ["المشارك", "المجموعة", "الحالة", "الحساسية", "الأدوية", "الغذاء", "للطوارئ"])
                      .map((h) => <th key={h} className="text-start font-semibold py-2 px-2 border-b border-line">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {healthRows.map((p) => (
                    <tr key={p.id} className="border-b border-line align-top">
                      <td className="py-2 px-2 font-semibold">{p.name}</td>
                      <td className="py-2 px-2 whitespace-nowrap">{gName(p.group_id)}</td>
                      {view === "food" ? <td className="py-2 px-2">{p.diet}</td> : (
                        <>
                          <td className="py-2 px-2">{p.health?.condition || "—"}</td>
                          <td className="py-2 px-2">{p.health?.allergy || "—"}</td>
                          <td className="py-2 px-2">{p.health?.meds || "—"}</td>
                          <td className="py-2 px-2">{p.diet || "—"}</td>
                          <td className="py-2 px-2 whitespace-nowrap">{p.health?.emergency || "—"}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {sec === "review" && (
        <>
          <Caption>ما يحتاج مراجعة قبل أن يُضاف: تسجيل مكرر، أو بيانات ناقصة.</Caption>
          {review.length === 0 ? <Empty>لا يوجد ما يحتاج مراجعة.</Empty> : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {review.map((p) => {
                const r = REVIEW[p.review!];
                const dup = p.review_of ? participants.find((x) => x.id === p.review_of) : null;
                return (
                  <li key={p.id} className="border-t border-line first:border-t-0 py-3 flex flex-wrap items-center gap-3">
                    <span className="flex-1 min-w-[200px] flex flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-2"><b className="text-[15px]">{p.name}</b><Badge tone={r.tone}>{r.label}</Badge></span>
                      <span className="text-[13px] text-muted">
                        {dup ? `يطابق «${dup.name}» المسجّل في المشروع` : r.hint}
                        {[p.age ? ` · ${p.age} سنة` : "", p.guardian_phone ? ` · ${p.guardian_phone}` : ""].join("")}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-2">
                      {p.review === "duplicate" ? (
                        <>
                          <Button disabled={pending} onClick={() => run(() => resolveParticipant(projectId, p.id, "drop"))}><Icon name="check" size={16} />دمج مع الموجود</Button>
                          <Button variant="ghost" disabled={pending} onClick={() => run(() => resolveParticipant(projectId, p.id, "keep"))}>تسجيل منفصل</Button>
                        </>
                      ) : (
                        <>
                          <Button disabled={pending} onClick={() => setDlg({ k: "form", id: p.id })}><Icon name="edit" size={16} />إكمال البيانات</Button>
                          <Button variant="ghost" disabled={pending} onClick={() => run(() => resolveParticipant(projectId, p.id, "keep"))}>إضافة كما هو</Button>
                          <Button variant="link" disabled={pending} onClick={() => run(() => resolveParticipant(projectId, p.id, "drop"))}>حذف</Button>
                        </>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {dlg?.k === "person" && (() => {
        const p = cur(dlg.id);
        if (!p) return null;
        return (
          <PersonDialog p={p} groups={groups} canManage={manage} healthFor={canHealth(p)} dietOnly={view === "food"}
            pending={pending} error={error} onClose={close}
            onEdit={() => setDlg({ k: "form", id: p.id })} onWithdraw={() => setDlg({ k: "withdraw", id: p.id })}
            onRestore={() => run(() => restoreParticipant(projectId, p.id))}
            onDelete={() => run(() => deleteParticipant(projectId, p.id), close)}
            onMove={(g) => run(() => moveParticipant(projectId, p.id, g || null))} />
        );
      })()}
      {dlg?.k === "form" && (
        <PersonForm projectId={projectId} p={dlg.id ? cur(dlg.id) : null} groups={groups} run={(fn, after) => run(async () => {
          const r = await fn();
          // إكمال بيانات معلّق: بعد الحفظ يُضاف للقائمة
          if (r.ok && dlg.id && cur(dlg.id)?.status === "review") return resolveParticipant(projectId, dlg.id, "keep");
          return r;
        }, after)} pending={pending} error={error} onClose={close} />
      )}
      {dlg?.k === "withdraw" && <WithdrawDialog projectId={projectId} p={cur(dlg.id)} run={run} pending={pending} error={error} onClose={close} />}
      {dlg?.k === "auto" && (
        <AutoDialog active={active} groupsCount={groups.length} pending={pending} error={error} onClose={close}
          apply={(plan) => run(() => applyGroups(projectId, plan), close)} />
      )}
      {dlg?.k === "group" && (() => {
        const g = dlg.id ? groups.find((x) => x.id === dlg.id) ?? null : null;
        return (
          <GroupDialog g={g} members={g ? active.filter((p) => p.group_id === g.id) : []} people={people} canManage={manage}
            pending={pending} error={error} onClose={close}
            save={(name, sup) => run(() => saveGroup(projectId, g?.id ?? null, name, sup), close)}
            remove={() => g && run(() => deleteGroup(projectId, g.id), close)}
            open={(p) => setDlg({ k: "person", id: p.id })} />
        );
      })()}
      {dlg?.k === "import" && <ImportDialog projectId={projectId} run={run} pending={pending} error={error} onClose={close} />}
      {dlg?.k === "export" && <ExportDialog projectId={projectId} canHealth={view !== "food"} onClose={close} />}
    </Card>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-[24px] bg-card shadow-[var(--shadow-card)] p-5"><EmptyState title="ما فيه مشاركين هنا بعد.">{children}</EmptyState></div>;
}
