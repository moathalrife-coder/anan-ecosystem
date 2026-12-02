"use client";

import { stageLarge } from "@/lib/stage";
import { arCount } from "@/lib/marketing";
import type React from "react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { CountUp } from "@/components/ui/CountUp";
import { Modal } from "@/components/ui/Modal";
import { MoreList, Section, Surface } from "@/components/ui/Section";
import { Field, FormError, Input, Select, Textarea } from "@/components/settings/form";
import { COMMITTEE_LABEL, type Committee } from "@/lib/team";
import { formatDate, formatSAR } from "@/lib/format";
import { INVOICE_STATUS, sum, type BudgetHead, type BudgetMove, type CustodyAccount, type CustodyTransfer, type Invoice, type LineTotals } from "@/lib/finance";
import {
  answerCustody, cancelCustody, cancelInvoice, cancelMove, decideInvoice, decideMove, deleteBudgetLine, finalizeBudget, requestMove,
  saveBudgetLine, sendCustody, submitInvoice,
} from "@/app/(app)/finance/actions";
import { AccountRow, MoveForm, MoveRow, MoveView, SendDialog, TransferRow, TransferView, type Recipient, type SendSource } from "./CustodyParts";
import { InvoiceForm, InvoiceView } from "./InvoiceDialogs";

type Res = { ok: boolean; error?: string };

/**
 * الميزانية والمصروفات (شاشة قصصية): وين وصلنا في الصرف، ثم المطلوب منك،
 * ثم البنود، ثم الفواتير.
 */
export function BudgetBoard({
  projectId, projectName, head, lines, invoices, userId, canEdit, open, canDecide, accountant = false, spendable, committees, initialInv, initialUpload,
  moves, decidableMoves, accounts, transfers, sendSources, recipients,
}: {
  projectId: string;
  projectName: string;
  moves: BudgetMove[];
  /** المناقلات التي يعتمدها المستخدم */
  decidableMoves: string[];
  accounts: CustodyAccount[];
  transfers: CustodyTransfer[];
  /** من أين يحوّل المستخدم عهدة لفريق المشروع (فارغة = لا تحويل) */
  sendSources: SendSource[];
  recipients: Recipient[];
  head: BudgetHead | null;
  lines: LineTotals[];
  invoices: Invoice[];
  userId: string;
  /** يوزع البنود ويعتمدها (قائد المشروع وقائد المرحلة ومدير المشاريع) */
  canEdit: boolean;
  /** الميزانية مفتوحة للتوزيع (مسودة، أو لمدير المشاريع) */
  open: boolean;
  canDecide: boolean;
  /** المحاسب يعتمد فواتيره؛ غيره فواتيره يعتمدها المحاسب */
  accountant?: boolean;
  /** البنود التي يرفع عليها المستخدم فواتير */
  spendable: string[];
  /** لجان المشروع المفعلة، لإضافة بند لجنة */
  committees: Committee[];
  initialInv?: string;
  initialUpload?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<Invoice | null>(() => invoices.find((i) => i.id === initialInv) ?? null);
  const [form, setForm] = useState<{ edit: Invoice | null; line?: string } | null>(initialUpload && spendable.length > 0 ? { edit: null } : null);
  const [lineDlg, setLineDlg] = useState<LineTotals | "new" | null>(null);
  const [finalize, setFinalize] = useState(false);
  const [moveDlg, setMoveDlg] = useState<BudgetMove | "new" | null>(null);
  const [trView, setTrView] = useState<CustodyTransfer | null>(null);
  const [sendDlg, setSendDlg] = useState(false);
  const run = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });
  const close = (set: () => void) => () => { setError(null); set(); };

  const planned = sum(lines.map((l) => l.planned));
  const spent = sum(lines.map((l) => l.spent));
  const reserved = sum(lines.map((l) => l.reserved));
  const remaining = planned - spent - reserved;
  const cap = head?.cap ?? null;
  const draft = head?.status !== "final";
  const over = lines.filter((l) => l.remaining < 0);
  const remById = Object.fromEntries(lines.map((l) => [l.id, l.remaining]));
  const spendLines = lines.filter((l) => spendable.includes(l.id)).map((l) => ({ id: l.id, name: l.name, remaining: l.remaining }));
  const myReturned = invoices.filter((i) => i.created_by === userId && i.status === "returned");
  const waiting = invoices.filter((i) => i.status === "pending");
  const pctUsed = planned > 0 ? Math.min(100, Math.round(((spent + reserved) / planned) * 100)) : 0;
  const pctSpent = planned > 0 ? Math.min(100, Math.round((spent / planned) * 100)) : 0;

  const stats = [
    { label: draft ? "الموزَّع على البنود" : "المعتمد", v: planned, hot: false },
    { label: "المصروف", v: spent, hot: false },
    { label: "بانتظار المحاسب", v: reserved, hot: false },
    { label: "المتبقي", v: remaining, hot: remaining < 0 },
  ];
  const lead = planned === 0
    ? "لم تُوزَّع الميزانية على البنود بعد."
    : `صُرف ${formatSAR(spent)} من ${formatSAR(planned)}${reserved ? `، و${formatSAR(reserved)} بانتظار المحاسب` : ""}.`;

  // الأهم أولاً: عهدة تنتظر تأكيدك، ثم فواتيرك المعادة، ثم مناقلة تنتظر قرارك، ثم اعتماد الميزانية، ثم رفع فاتورة
  const showFinalize = canEdit && draft;
  const incoming = transfers.filter((t) => t.to_id === userId && t.status === "pending");
  const toDecide = moves.filter((m) => m.status === "pending" && decidableMoves.includes(m.id));
  const lineName = (id: string) => lines.find((l) => l.id === id)?.name ?? "";
  const moveAvail = Object.fromEntries(lines.map((l) => [l.id, l.remaining - sum(moves.filter((m) => m.status === "pending" && m.from_line === l.id).map((m) => m.amount))]));
  const canMove = canEdit && !draft;
  type Feat = { key: string; icon: "flag" | "camera" | "warning" | "wallet" | "coins"; badge: React.ReactNode; title: string; meta: string; action: string; onClick: () => void };
  const feats: Feat[] = [
    ...incoming.map((t) => ({ key: `t${t.id}`, icon: "wallet" as const, badge: "عهدة بانتظار تأكيدك",
      title: `${formatSAR(t.amount)} من ${t.sender?.full_name ?? "الخزينة"}`, meta: t.purpose, action: "تأكيد الاستلام", onClick: () => setTrView(t) })),
    ...myReturned.map((i) => ({ key: `i${i.id}`, icon: "warning" as const, badge: "مُعادة للتصحيح",
      title: `${i.vendor} · ${formatSAR(Number(i.total))}`, meta: i.decision_note ?? "", action: "تصحيح", onClick: () => setForm({ edit: i }) })),
    ...toDecide.map((m) => ({ key: `m${m.id}`, icon: "coins" as const, badge: "مناقلة بانتظار قرارك",
      title: `${lineName(m.from_line)} ← ${lineName(m.to_line)} · ${formatSAR(m.amount)}`, meta: `${m.requester?.full_name ?? ""}: ${m.reason}`, action: "مراجعة", onClick: () => setMoveDlg(m) })),
    ...(showFinalize ? [{ key: "fin", icon: "flag" as const,
      badge: cap !== null ? `موزَّع ${formatSAR(planned)} من ${formatSAR(cap)}` : `موزَّع ${formatSAR(planned)}`,
      title: "اعتماد الميزانية التفصيلية",
      meta: cap !== null && planned > cap ? "المجموع أكبر من المعتمد في المقترح. خفّض بعض البنود أولاً." : "بعد الاعتماد يتغير البند بالمناقلة فقط.",
      action: "اعتماد", onClick: () => setFinalize(true) }] : []),
  ];
  const primaryUpload = feats.length === 0 && spendLines.length > 0;
  if (primaryUpload)
    feats.push({ key: "up", icon: "camera", badge: spendLines.length === 1 ? spendLines[0].name : `${arCount(spendLines.length, ["بند واحد", "بندان", "بنود", "بنداً"])} تصرف منها`,
      title: "رفع فاتورة", meta: "صوّرها بالجوال، واكتب الجهة والمبلغ، وتصل للمحاسب.", action: "رفع فاتورة", onClick: () => setForm({ edit: null }) });
  const needLead = incoming.length ? "وصلتك عهدة: أكّد استلامها لتدخل رصيدك." : myReturned.length ? "فواتير أعادها المحاسب لتصحيحها."
    : toDecide.length ? "مناقلة بين البنود تنتظر قرارك." : showFinalize ? "وزّع الميزانية على البنود ثم اعتمدها، فيكتمل متطلبها."
      : spendLines.length ? "صرفت شيئاً؟ ارفع فاتورته على بندها." : "لا شيء ينتظرك هنا.";

  // بند لجنة موقوفة: يختفي إن كان فارغاً، ويظهر بتنبيه إن بقي عليه مبلغ أو صرف
  const stopped = (l: LineTotals) => l.grp === "committee" && !!l.committee && !committees.includes(l.committee);
  const committeeLines = lines.filter((l) => l.grp === "committee" && (!stopped(l) || l.planned > 0 || l.spent + l.reserved > 0));
  const stoppedFunded = committeeLines.filter((l) => stopped(l) && l.planned > 0);
  const otherLines = lines.filter((l) => l.grp !== "committee");
  const active = invoices.filter((i) => i.status === "pending" || i.status === "returned");
  const done = invoices.filter((i) => i.status !== "pending" && i.status !== "returned");

  return (
    <div className="flex flex-col gap-8">
      {/* ١. وين وصلنا */}
      <Section order={0} title="وين وصلنا" lead={lead}>
        <Surface className="py-5 flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <span className="h-2.5 rounded-full overflow-hidden bg-surface-2 flex" role="img" aria-label={`المصروف ${pctSpent}٪ والمحجوز حتى ${pctUsed}٪`}>
              <span className="motion-fill block h-full bg-blue" style={{ width: `${pctSpent}%` } as React.CSSProperties} />
              <span className="motion-fill block h-full bg-blue/35" style={{ width: `${pctUsed - pctSpent}%`, "--i": 1 } as React.CSSProperties} />
            </span>
            <span className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
              <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full bg-blue" />مصروف {pctSpent}٪</span>
              <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full bg-blue/35" />بانتظار المحاسب</span>
              {cap !== null && <span>المعتمد في المقترح {formatSAR(cap)}</span>}
            </span>
          </div>
          <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 gap-y-4 border-t border-line pt-5">
            {stats.map((s) => (
              <div key={s.label} className="flex flex-col-reverse gap-0.5 px-1 sm:border-s sm:first:border-s-0 border-line sm:ps-5 sm:first:ps-1 min-w-0">
                <dt className="text-[13px] text-muted">{s.label}</dt>
                <dd className={`m-0 font-display text-[32px] leading-[44px] font-bold whitespace-nowrap ${s.hot ? "text-accent-text" : ""}`}>
                  {s.v < 0 && "-"}
                  <CountUp value={Math.abs(Math.round(s.v))} group />
                  <span className="text-[13px] font-normal text-muted ms-1">ر.س</span>
                </dd>
              </div>
            ))}
          </dl>
        </Surface>
      </Section>

      {/* الزر الثابت على الجوال («هوية عنان 2026»، StickyCTA): أهم فعل هنا، كبسولة برتقالية أسفل الشاشة */}
      {spendLines.length > 0 && !form && (
        <div className="no-print sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-6 bg-gradient-to-t from-page via-page/90 to-transparent pointer-events-none">
          <button type="button" onClick={() => setForm({ edit: null })} className="pointer-events-auto w-full min-h-13 rounded-full bg-accent text-on-accent font-bold text-[16px] inline-flex items-center justify-center gap-2 shadow-[var(--shadow-card)] cursor-pointer">
            <Icon name="camera" size={20} />
            رفع فاتورة
          </button>
        </div>
      )}
      {spendLines.length > 0 && <div aria-hidden className="sm:hidden h-16" />}
      {/* ٢. المطلوب الآن */}
      <Section
        order={1}
        title="المطلوب الآن"
        lead={needLead}
        action={spendLines.length > 0 && !primaryUpload ? (
          <Button variant="ghost" onClick={() => setForm({ edit: null })}><Icon name="camera" size={16} />رفع فاتورة</Button>
        ) : undefined}
      >
        <div className="flex flex-col gap-3">
          {feats.map(({ key, ...f }, k) => <Featured key={key} {...f} primary={k === 0} />)}
          {canDecide && waiting.length > 0 && (
            <Surface>
              <Link href="/finance" className="group no-underline text-navy hover:text-navy flex items-center gap-3 min-h-14 py-2 -mx-3 px-3 rounded-[12px] hover:bg-soft">
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="text-[15px] font-semibold">{waiting.length} {waiting.length === 1 ? "فاتورة" : "فواتير"} بانتظار اعتمادك</span>
                  <span className="text-[13px] text-muted">في طابور المالية مع فواتير المشاريع الأخرى، أو افتحها من القائمة أدناه.</span>
                </span>
                <Icon name="forward" size={16} className="text-blue transition-transform group-hover:-translate-x-1" />
              </Link>
            </Surface>
          )}
          {stoppedFunded.length > 0 && (
            <p className="m-0 px-1 text-[14px] text-warning">
              {stoppedFunded.map((l) => l.name).join("، ")}: {stoppedFunded.length === 1 ? "لجنة موقوفة وعليها" : "لجان موقوفة وعليها"} مبلغ. {draft ? "انقله لبند آخر قبل اعتماد الميزانية." : "انقله بالمناقلة لبند آخر."}
            </p>
          )}
          {over.length > 0 && (
            <p className="m-0 px-1 text-[14px] text-warning">
              {over.map((l) => l.name).join("، ")}: المصروف تجاوز المعتمد. الحل بالمناقلة من بند فيه فائض.
            </p>
          )}
        </div>
      </Section>

      {/* ٣. البنود */}
      <Section order={2} title="البنود" lead={draft ? "الميزانية مسودة: يوزعها قائد المشروع ثم يعتمدها." : `اعتُمدت${head?.finalized_at ? ` في ${formatDate(head.finalized_at)}` : ""}.`}
        action={canEdit && open ? <Button variant="link" onClick={() => setLineDlg("new")}><Icon name="plus" size={16} />إضافة بند</Button>
          : canMove ? <Button variant="link" onClick={() => setMoveDlg("new")}><Icon name="coins" size={16} />مناقلة بين البنود</Button> : undefined}>
        <Surface>
          {[["بنود اللجان", committeeLines], ["البنود العامة", otherLines]].map(([label, list]) =>
            (list as LineTotals[]).length ? (
              <div key={label as string} className="border-t border-line first:border-t-0">
                <p className="m-0 pt-3 pb-1 text-[13px] font-semibold text-muted">{label as string}</p>
                <ul className="m-0 p-0 list-none flex flex-col">
                  {(list as LineTotals[]).map((l, k) => (
                    <li key={l.id} className="border-t border-line first:border-t-0 flex flex-col">
                      <button type="button" onClick={() => setLineDlg(l)}
                        className="text-start cursor-pointer flex flex-col gap-2 py-3 -mx-3 px-3 rounded-[12px] hover:bg-soft transition-colors">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                          <span className="text-[15px] font-semibold">{l.name}{stopped(l) && <span className="ms-2 text-[13px] font-normal text-accent-text">موقوفة</span>}</span>
                          <span className={`text-[13px] ${l.remaining < 0 ? "text-accent-text font-semibold" : "text-muted"}`}>
                            {l.planned === 0 && l.spent + l.reserved === 0 ? "لم يُوزَّع له مبلغ" : `${formatSAR(l.spent + l.reserved)} من ${formatSAR(l.planned)} · ${l.remaining < 0 ? "تجاوز" : "يبقى"} ${formatSAR(Math.abs(l.remaining))}`}
                          </span>
                        </span>
                        {l.planned > 0 && (
                          <span className="h-1.5 rounded-full overflow-hidden bg-surface-2 flex">
                            <span className={`motion-fill block h-full ${l.remaining < 0 ? "bg-orange" : "bg-blue"}`} style={{ width: `${Math.min(100, l.pct)}%`, "--i": k } as React.CSSProperties} />
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
        </Surface>
      </Section>

      {/* ٤. المناقلات */}
      {moves.length > 0 && (
        <Section order={3} title="المناقلات" lead="نقل مبالغ بين البنود بعد اعتماد الميزانية، مع سببها وقرارها.">
          <Surface>
            <ul className="m-0 p-0 list-none flex flex-col">
              {moves.slice(0, 3).map((m) => <MoveRow key={m.id} m={m} lines={lines} onOpen={() => setMoveDlg(m)} />)}
            </ul>
            <MoreList count={moves.length - 3}>
              <ul className="m-0 p-0 list-none flex flex-col">
                {moves.slice(3).map((m) => <MoveRow key={m.id} m={m} lines={lines} onOpen={() => setMoveDlg(m)} />)}
              </ul>
            </MoreList>
          </Surface>
        </Section>
      )}

      {/* ٥. العهد */}
      {(accounts.length > 0 || transfers.length > 0 || sendSources.length > 0) && (
        <Section order={4} title="العهد" lead="كل ريال يُتتبَّع: من قائد المرحلة إلى قائد المشروع ثم اللجان، وكل تحويل يؤكده مستلمه."
          action={sendSources.length > 0 ? <Button variant="link" onClick={() => setSendDlg(true)}><Icon name="wallet" size={16} />تحويل عهدة</Button> : undefined}>
          {accounts.length > 0 ? (
            <Surface>
              <ul className="m-0 p-0 list-none flex flex-col">
                {accounts.map((a) => <AccountRow key={`${a.holder_id}${a.project_id}`} a={a} />)}
              </ul>
              {transfers.length > 0 && (
                <MoreList count={transfers.length}>
                  <p className="m-0 pt-1 pb-1 text-[13px] font-semibold text-muted">سجل التحويلات</p>
                  <ul className="m-0 p-0 list-none flex flex-col">
                    {transfers.map((t) => <TransferRow key={t.id} t={t} onOpen={() => setTrView(t)} />)}
                  </ul>
                </MoreList>
              )}
            </Surface>
          ) : transfers.length > 0 ? (
            <Surface>
              <ul className="m-0 p-0 list-none flex flex-col">
                {transfers.map((t) => <TransferRow key={t.id} t={t} onOpen={() => setTrView(t)} />)}
              </ul>
            </Surface>
          ) : (
            <Surface><p className="m-0 py-4 text-[15px] text-muted">لا عهدة في المشروع بعد. حين تحوّل عهدة لفريق المشروع تظهر هنا مع رصيد كل صاحب عهدة.</p></Surface>
          )}
        </Section>
      )}

      {/* ٦. الفواتير */}
      <Section order={5} title="الفواتير" lead={invoices.length ? `${invoices.length === 1 ? "فاتورة واحدة تظهر" : invoices.length === 2 ? "فاتورتان تظهران" : `${invoices.length} فواتير تظهر`} لك. يرى كل عضو فواتير لجنته، والقيادة والمالية يرون الكل.` : "تظهر هنا فواتير لجنتك وحالتها. القيادة والمالية يرون كل فواتير المشروع."}>
        {invoices.length > 0 && (
          <Surface>
            <ul className="m-0 p-0 list-none flex flex-col">
              {[...active, ...done].slice(0, 6).map((i) => <InvoiceRow key={i.id} i={i} onOpen={() => setView(i)} />)}
            </ul>
            <MoreList count={active.length + done.length - 6}>
              <ul className="m-0 p-0 list-none flex flex-col">
                {[...active, ...done].slice(6).map((i) => <InvoiceRow key={i.id} i={i} onOpen={() => setView(i)} />)}
              </ul>
            </MoreList>
          </Surface>
        )}
      </Section>

      {view && (
        <InvoiceView inv={view} remaining={remById[view.line_id]} canDecide={canDecide && (accountant || (view.created_by !== userId && view.payer_id !== userId))} mine={view.created_by === userId}
          pending={pending} error={error} onClose={close(() => setView(null))}
          onDecide={(d, note) => run(() => decideInvoice(projectId, view.id, d, note), () => setView(null))}
          onCancel={() => run(() => cancelInvoice(projectId, view.id), () => setView(null))}
          onEdit={() => { setForm({ edit: view }); setView(null); }} />
      )}
      {form && (
        <InvoiceForm projectId={projectId} lines={form.edit ? lines.filter((l) => spendable.includes(l.id) || l.id === form.edit!.line_id).map((l) => ({ id: l.id, name: l.name, remaining: l.remaining + (l.id === form.edit!.line_id && form.edit!.status === "pending" ? Number(form.edit!.total) : 0) })) : spendLines}
          initial={form.edit} initialLine={form.line} pending={pending} error={error} onClose={close(() => setForm(null))}
          onSend={(fd) => run(async () => (await stageLarge(fd, `projects/${String(fd.get("project"))}/invoices`).then((e) => e && { ok: false, error: e })) || submitInvoice(fd), () => setForm(null))} />
      )}
      {lineDlg && (
        <LineDialog line={lineDlg === "new" ? null : lineDlg} editable={canEdit && open} committees={committees.filter((c) => !lines.some((l) => l.committee === c))}
          canSpend={lineDlg !== "new" && spendable.includes(lineDlg.id)} invoices={lineDlg === "new" ? [] : invoices.filter((i) => i.line_id === lineDlg.id)}
          pending={pending} error={error} onClose={close(() => setLineDlg(null))}
          onSave={(v) => run(() => saveBudgetLine({ project: projectId, id: lineDlg === "new" ? null : lineDlg.id, ...v }), () => setLineDlg(null))}
          onDelete={() => lineDlg !== "new" && run(() => deleteBudgetLine(projectId, lineDlg.id), () => setLineDlg(null))}
          onUpload={() => { if (lineDlg !== "new") setForm({ edit: null, line: lineDlg.id }); setLineDlg(null); }}
          onOpenInvoice={(i) => { setLineDlg(null); setView(i); }} />
      )}
      {moveDlg === "new" && (
        <MoveForm lines={lines} available={moveAvail} pending={pending} error={error} onClose={close(() => setMoveDlg(null))}
          onSend={(v) => run(() => requestMove({ project: projectId, ...v }), () => setMoveDlg(null))} />
      )}
      {moveDlg && moveDlg !== "new" && (
        <MoveView m={moveDlg} lines={lines} canDecide={decidableMoves.includes(moveDlg.id)} mine={moveDlg.requested_by === userId}
          pending={pending} error={error} onClose={close(() => setMoveDlg(null))}
          onDecide={(a, note) => run(() => decideMove(projectId, moveDlg.id, a, note), () => setMoveDlg(null))}
          onCancel={() => run(() => cancelMove(projectId, moveDlg.id), () => setMoveDlg(null))} />
      )}
      {trView && (
        <TransferView t={trView} me={userId} pending={pending} error={error} onClose={close(() => setTrView(null))}
          onAnswer={(a, note) => run(() => answerCustody(projectId, trView.id, a, note), () => setTrView(null))}
          onCancel={() => run(() => cancelCustody(projectId, trView.id), () => setTrView(null))} />
      )}
      {sendDlg && (
        <SendDialog sources={sendSources} recipients={recipients} project={projectId} projectLabel={projectName} pending={pending} error={error}
          onClose={close(() => setSendDlg(false))} onSend={(fd) => run(async () => (await stageLarge(fd, "custody").then((e) => e && { ok: false, error: e })) || sendCustody(fd), () => setSendDlg(false))} />
      )}
      {finalize && (
        <Modal open onClose={close(() => setFinalize(false))} title="اعتماد الميزانية التفصيلية" icon="flag"
          footer={<>
            <Button variant="ghost" onClick={close(() => setFinalize(false))}>إلغاء</Button>
            <Button disabled={pending} onClick={() => run(() => finalizeBudget(projectId), () => setFinalize(false))}>اعتماد</Button>
          </>}>
          <FormError error={error} />
          <p className="m-0 text-[15px] leading-7">
            مجموع البنود {formatSAR(planned)}{cap !== null ? ` من المعتمد في المقترح ${formatSAR(cap)}` : ""}. بعد الاعتماد يكتمل متطلب «الميزانية التفصيلية»،
            ويصل إشعار لقائد المرحلة، ولا يتغير مبلغ بند إلا بمناقلة.
          </p>
        </Modal>
      )}
    </div>
  );
}

function Featured({ icon, badge, title, meta, action, onClick, primary = false }: {
  icon: "flag" | "camera" | "warning" | "wallet" | "coins"; badge: React.ReactNode; title: string; meta: string; action: string; onClick: () => void; primary?: boolean;
}) {
  return (
    <FeatureCard onClick={onClick} icon={icon} state={badge} tone={primary || icon === "warning" ? "accent" : "calm"}
      title={title} meta={meta || undefined} action={action} quiet={!primary} />
  );
}

export function InvoiceRow({ i, onOpen, meta, hideStatus = false }: { i: Invoice; onOpen: () => void; meta?: string; hideStatus?: boolean }) {
  const st = INVOICE_STATUS[i.status];
  return (
    <li className="border-t border-line first:border-t-0 flex flex-col">
      <button type="button" onClick={onOpen}
        className="cursor-pointer text-start flex items-center gap-3 min-h-14 py-2 -mx-3 px-3 rounded-[12px] transition-colors hover:bg-soft">
        <span className="flex-1 min-w-0 flex flex-col">
          <span className="text-[15px] font-semibold break-words">{i.vendor}</span>
          <span className="text-[13px] text-muted">{meta ?? [i.line?.name, i.creator?.full_name, i.spent_on ? formatDate(i.spent_on) : null].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="flex flex-col items-end gap-1 flex-none">
          <span className="text-[15px] font-semibold whitespace-nowrap">{formatSAR(Number(i.total))}</span>
          {!hideStatus && <Badge tone={st.tone}>{st.label}</Badge>}
        </span>
      </button>
    </li>
  );
}

function LineDialog({ line, editable, committees, canSpend, invoices, pending, error, onClose, onSave, onDelete, onUpload, onOpenInvoice }: {
  line: LineTotals | null; editable: boolean; committees: Committee[]; canSpend: boolean; invoices: Invoice[]; pending: boolean; error: string | null;
  onClose: () => void; onSave: (v: { name: string; committee: Committee | null; planned: string; note: string }) => void;
  onDelete: () => void; onUpload: () => void; onOpenInvoice: (i: Invoice) => void;
}) {
  const [name, setName] = useState(line?.name ?? "");
  const [committee, setCommittee] = useState<Committee | "">("");
  const [planned, setPlanned] = useState(line ? String(line.planned) : "");
  const [note, setNote] = useState(line?.note ?? "");
  const [confirmDel, setConfirmDel] = useState(false);
  const deletable = editable && line && invoices.length === 0;
  return (
    <Modal open onClose={onClose} title={line ? line.name : "إضافة بند"} subtitle={line?.committee ? COMMITTEE_LABEL[line.committee] : line ? "بند عام" : undefined} icon="coins"
      footer={
        <div className="flex flex-wrap justify-between gap-2 w-full">
          <span>
            {deletable && (confirmDel ? (
              <Button className="bg-danger! hover:bg-danger!" disabled={pending} onClick={onDelete}>تأكيد حذف البند</Button>
            ) : (
              <Button variant="ghost" onClick={() => setConfirmDel(true)}>حذف البند</Button>
            ))}
          </span>
          <span className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={onClose}>إغلاق</Button>
            {canSpend && !editable && <Button onClick={onUpload}><Icon name="camera" size={16} />فاتورة على هذا البند</Button>}
            {editable && <Button disabled={pending} onClick={() => onSave({ name, committee: committee || null, planned, note })}>حفظ</Button>}
          </span>
        </div>
      }>
      <FormError error={error} />
      {line && (
        <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {([["المعتمد", line.planned], ["المصروف", line.spent], ["بانتظار المحاسب", line.reserved], ["المتبقي", line.remaining]] as const).map(([l, v]) => (
            <div key={l} className="flex flex-col">
              <dt className="text-[13px] text-muted">{l}</dt>
              <dd className={`m-0 text-[15px] font-semibold ${l === "المتبقي" && v < 0 ? "text-accent-text" : ""}`}>{formatSAR(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      {editable && (
        <>
          {!line && (
            <>
              <Field label="اسم البند">
                <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="مثل: المواصلات" />
              </Field>
              {committees.length > 0 && (
                <Field label="يتبع لجنة؟" hint="بند اللجنة ترفع اللجنة فواتيره، والبند العام يرفعها قائد المشروع.">
                  <Select value={committee} onChange={(e) => { const c = e.target.value as Committee | ""; setCommittee(c); if (c) setName(COMMITTEE_LABEL[c]); }}>
                    <option value="">بند عام</option>
                    {committees.map((c) => <option key={c} value={c}>{COMMITTEE_LABEL[c]}</option>)}
                  </Select>
                </Field>
              )}
            </>
          )}
          <Field label="المبلغ المعتمد (ريال)" hint={line && line.spent + line.reserved > 0 ? `لا يقل عن المصروف والمحجوز: ${formatSAR(line.spent + line.reserved)}` : undefined}>
            <Input type="number" inputMode="decimal" min={0} step="0.01" value={planned} onChange={(e) => setPlanned(e.target.value)} />
          </Field>
          <Field label="ملاحظة (اختياري)">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
          </Field>
        </>
      )}
      {!editable && line?.note && <p className="m-0 text-[14px] text-muted">{line.note}</p>}
      {line && (
        <div className="flex flex-col">
          <span className="text-[13px] font-semibold text-muted pb-1">الفواتير على البند</span>
          {invoices.length ? (
            <ul className="m-0 p-0 list-none flex flex-col">
              {invoices.map((i) => <InvoiceRow key={i.id} i={i} onOpen={() => onOpenInvoice(i)} meta={[i.creator?.full_name, i.spent_on ? formatDate(i.spent_on) : null].filter(Boolean).join(" · ")} />)}
            </ul>
          ) : (
            <p className="m-0 text-[14px] text-muted">لا فواتير على هذا البند بعد.</p>
          )}
          {canSpend && editable && (
            <span className="pt-2"><Button variant="link" onClick={onUpload}><Icon name="camera" size={16} />فاتورة على هذا البند</Button></span>
          )}
        </div>
      )}
    </Modal>
  );
}

