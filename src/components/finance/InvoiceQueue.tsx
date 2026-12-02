"use client";

import { stageLarge } from "@/lib/stage";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { CountUp } from "@/components/ui/CountUp";
import { MoreList, Section, Surface } from "@/components/ui/Section";
import { FormError } from "@/components/settings/form";
import { formatDate, formatSAR } from "@/lib/format";
import { committeeOf } from "@/lib/team";
import { isClean, sum, type CustodyAccount, type CustodyTransfer, type Invoice } from "@/lib/finance";
import { answerCustody, approveInvoices, cancelCustody, decideInvoice, reimburseInvoices, sendCustody, settleCustody } from "@/app/(app)/finance/actions";
import { AccountRow, SendDialog, SettleDialog, TransferRow, TransferView, type Recipient } from "./CustodyParts";
import { InvoiceView } from "./InvoiceDialogs";
import { InvoiceRow } from "./BudgetBoard";

type Res = { ok: boolean; error?: string };
type Reimb = Invoice & { payer: { full_name: string } | null };

/** المالية (شاشة قصصية): كم ينتظر، ثم ما ينتظر قرارك، ثم الاسترداد والعهد، ثم آخر القرارات */
export function InvoiceQueue({ queue, recent, remaining, canDecide: canAll, accountant = false, stageProjects = [], today, userId, reimburse, accounts, transfers, canManage, recipients, projects, reports }: {
  queue: Invoice[];
  recent: Invoice[];
  remaining: Record<string, number>;
  canDecide: boolean;
  /** المحاسب يعتمد فواتيره؛ غيره فواتيره يعتمدها المحاسب */
  accountant?: boolean;
  /** مشاريع يعتمد فواتيرها المستخدم كقائد مرحلة (عدا فواتيره) */
  stageProjects?: string[];
  today: string;
  userId: string;
  reimburse: Reimb[];
  accounts: CustodyAccount[];
  transfers: CustodyTransfer[];
  /** يصدر العهد من الخزينة ويسوّيها ويسجل الاسترداد (المحاسب ومدير المشاريع) */
  canManage: boolean;
  recipients: Recipient[];
  /** جدول المشاريع والتقارير (تُبنى في الخادم) */
  projects?: ReactNode;
  reports?: ReactNode;
}) {
  const router = useRouter();
  const own = (i: Invoice) => i.created_by === userId || i.payer_id === userId;
  const canInv = (i: Invoice) => (canAll && (accountant || !own(i))) || (stageProjects.includes(i.project_id) && !own(i));
  const canDecide = canAll || stageProjects.length > 0;
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<Invoice | null>(null);
  const [trView, setTrView] = useState<CustodyTransfer | null>(null);
  const [settle, setSettle] = useState<CustodyAccount | null>(null);
  const [sendDlg, setSendDlg] = useState(false);
  const [rPicked, setRPicked] = useState<Set<string>>(() => new Set());
  const run = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });
  const close = (set: () => void) => () => { setError(null); set(); };
  const incoming = transfers.filter((t) => t.to_id === userId && t.status === "pending");
  const inHand = sum(accounts.filter((a) => a.balance > 0).map((a) => a.balance));
  const openAcc = accounts.filter((a) => a.balance !== 0 || a.pending_in > 0);
  const closedAcc = accounts.filter((a) => !openAcc.includes(a));
  const rChosen = reimburse.filter((i) => rPicked.has(i.id));
  const waitingCount = queue.length + incoming.length + (canManage ? reimburse.length : 0);
  const clean = useMemo(() => queue.filter((i) => isClean(i, remaining[i.line_id])), [queue, remaining]);
  const review = queue.filter((i) => !clean.includes(i));
  const [picked, setPicked] = useState<Set<string>>(() => new Set(clean.filter(canInv).map((i) => i.id)));
  const chosen = clean.filter((i) => picked.has(i.id) && canInv(i));
  const oldest = queue[0] ? Math.max(0, Math.round((Date.parse(today) - Date.parse(queue[0].created_at.slice(0, 10))) / 86400000)) : 0;

  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulk = () =>
    start(async () => {
      setError(null);
      const r = await approveInvoices(chosen.map((i) => i.id));
      if (!r.ok) return setError(r.error);
      setNotice(`اعتُمدت ${r.count ?? 0} من ${chosen.length}.`);
      router.refresh();
    });

  const stats = [
    { label: "بانتظار قرارك", v: waitingCount, hot: waitingCount > 0 },
    { label: "فواتير منتظرة (ر.س)", v: Math.round(sum(queue.map((i) => i.total))), money: true },
    { label: "في يد أصحاب العهد (ر.س)", v: Math.round(inHand), money: true },
    { label: "أقدم انتظار (يوم)", v: oldest, hot: oldest >= 3 },
  ];
  const meta = (i: Invoice) => [i.project_name, i.line?.name ?? committeeOf(i.committee), i.creator?.full_name].filter(Boolean).join(" · ");

  return (
    <div className="flex flex-col gap-8">
      <Section order={0} title="وين وصلنا" lead={waitingCount ? `${waitingCount === 1 ? "طلب واحد ينتظر" : waitingCount === 2 ? "طلبان ينتظران" : waitingCount <= 10 ? `${waitingCount} طلبات تنتظر` : `${waitingCount} طلباً ينتظر`} قرارك عبر المشاريع (فواتير، تحويلات، استرداد).` : "لا شيء ينتظر القرار الآن."}>
        <Surface className="py-5">
          <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 gap-y-4">
            {stats.map((s) => (
              <div key={s.label} className="flex flex-col-reverse gap-0.5 px-1 sm:border-s sm:first:border-s-0 border-line sm:ps-5 sm:first:ps-1">
                <dt className="text-[13px] text-muted">{s.label}</dt>
                <dd className={`m-0 font-display text-[32px] leading-[44px] font-bold ${s.hot ? "text-accent-text" : ""}`}>
                  <CountUp value={s.v} group={s.money} />
                </dd>
              </div>
            ))}
          </dl>
        </Surface>
      </Section>

      <Section order={1} title={canDecide ? "بانتظار قرارك" : "بانتظار المحاسب"}
        lead={canDecide ? "السليمة محددة للاعتماد الجماعي. ما عليه ملاحظة أو بلا فاتورة يُفتح ويُقرر وحده." : "تقدر تفتح الفاتورة وتشوفها، والقرار للمحاسب."}>
        <FormError error={error} />
        {notice && <p role="status" className="m-0 px-1 text-[14px] text-success">{notice}</p>}
        {incoming.length > 0 && (
          <Surface>
            <p className="m-0 pt-3 pb-1 text-[13px] font-semibold text-muted">عهدة بانتظار تأكيد استلامك</p>
            <ul className="m-0 p-0 list-none flex flex-col">
              {incoming.map((t) => <TransferRow key={t.id} t={t} showProject onOpen={() => setTrView(t)} />)}
            </ul>
          </Surface>
        )}
        {queue.length === 0 ? (
          <Surface><p className="m-0 py-4 text-[15px] text-muted">كل الفواتير مقررة. أي فاتورة جديدة تُرفع تظهر هنا ويصلك إشعار بها.</p></Surface>
        ) : (
          <div className="flex flex-col gap-3">
            {clean.length > 0 && (
              <Surface>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 pb-1">
                  <span className="text-[13px] font-semibold text-muted">سليمة ({clean.length})</span>
                  {canDecide && (
                    <Button disabled={pending || chosen.length === 0} onClick={bulk}>
                      <Icon name="check" size={16} />
                      اعتماد المحدد ({chosen.length}) · {formatSAR(sum(chosen.map((i) => i.total)))}
                    </Button>
                  )}
                </div>
                <ul className="m-0 p-0 list-none flex flex-col">
                  {clean.map((i) => (
                    <li key={i.id} className="border-t border-line first:border-t-0 flex items-center gap-1">
                      {canInv(i) && (
                        <label className="w-10 h-10 inline-flex items-center justify-center flex-none cursor-pointer">
                          <input type="checkbox" checked={picked.has(i.id)} onChange={() => toggle(i.id)} aria-label={`تحديد ${i.vendor}`} className="w-5 h-5 accent-[var(--color-blue)]" />
                        </label>
                      )}
                      <ul className="flex-1 min-w-0 m-0 p-0 list-none flex flex-col">
                        <InvoiceRow i={i} hideStatus onOpen={() => setView(i)} meta={`${meta(i)} · ${formatDate(i.created_at)}`} />
                      </ul>
                    </li>
                  ))}
                </ul>
              </Surface>
            )}
            {review.length > 0 && (
              <Surface>
                <p className="m-0 pt-3 pb-1 text-[13px] font-semibold text-muted">تُراجع وحدها ({review.length})</p>
                <ul className="m-0 p-0 list-none flex flex-col">
                  {review.map((i) => <InvoiceRow key={i.id} i={i} hideStatus onOpen={() => setView(i)} meta={`${meta(i)} · ${reasonOf(i, remaining[i.line_id])}`} />)}
                </ul>
              </Surface>
            )}
          </div>
        )}
      </Section>

      {canManage && reimburse.length > 0 && (
        <Section order={2} title="للاسترداد" lead="فواتير دفعها أصحابها شخصياً واعتُمدت. حدّد ما صرفته لهم.">
          <Surface>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 pb-1">
              <span className="text-[13px] font-semibold text-muted">{formatSAR(sum(reimburse.map((i) => i.total)))} {people(new Set(reimburse.map((i) => i.payer_id)).size)}</span>
              <Button variant="ghost" disabled={pending || rChosen.length === 0}
                onClick={() => run(() => reimburseInvoices(rChosen.map((i) => i.id)), () => setRPicked(new Set()))}>
                <Icon name="check" size={16} />
                صُرف ({rChosen.length}) · {formatSAR(sum(rChosen.map((i) => i.total)))}
              </Button>
            </div>
            <ul className="m-0 p-0 list-none flex flex-col">
              {reimburse.map((i) => (
                <li key={i.id} className="border-t border-line first:border-t-0 flex items-center gap-1">
                  <label className="w-10 h-10 inline-flex items-center justify-center flex-none cursor-pointer">
                    <input type="checkbox" checked={rPicked.has(i.id)} aria-label={`تحديد ${i.vendor}`} className="w-5 h-5 accent-[var(--color-blue)]"
                      onChange={() => setRPicked((x) => { const n = new Set(x); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; })} />
                  </label>
                  <ul className="flex-1 min-w-0 m-0 p-0 list-none flex flex-col">
                    <InvoiceRow i={i} hideStatus onOpen={() => setView(i)} meta={`لـ ${i.payer?.full_name ?? ""} · ${i.project_name}`} />
                  </ul>
                </li>
              ))}
            </ul>
          </Surface>
        </Section>
      )}

      {projects}

      <Section order={4} title="العهد عبر المشاريع"
        lead={accounts.length ? "من الخزينة إلى قادة المراحل، ثم المشاريع واللجان. لا يُغلق مشروع وفيه عهدة مفتوحة." : "حين تُحوَّل عهدة تظهر هنا مع رصيد كل صاحب عهدة."}
        action={canManage ? <Button variant="link" onClick={() => setSendDlg(true)}><Icon name="wallet" size={16} />تحويل عهدة</Button> : undefined}>
        {accounts.length > 0 && (
          <Surface>
            <ul className="m-0 p-0 list-none flex flex-col">
              {openAcc.map((a) => <AccountRow key={`${a.holder_id}${a.project_id}`} a={a} showProject onOpen={canManage ? () => setSettle(a) : undefined} />)}
            </ul>
            {openAcc.length === 0 && <p className="m-0 py-3 text-[15px] text-muted">كل العهد مسوّاة.</p>}
            <MoreList count={closedAcc.length + transfers.length}>
              {closedAcc.length > 0 && (
                <>
                  <p className="m-0 pt-1 pb-1 text-[13px] font-semibold text-muted">عهد مسوّاة</p>
                  <ul className="m-0 p-0 list-none flex flex-col">
                    {closedAcc.map((a) => <AccountRow key={`${a.holder_id}${a.project_id}`} a={a} showProject />)}
                  </ul>
                </>
              )}
              <p className="m-0 pt-3 pb-1 text-[13px] font-semibold text-muted">سجل التحويلات</p>
              <ul className="m-0 p-0 list-none flex flex-col">
                {transfers.map((t) => <TransferRow key={t.id} t={t} showProject onOpen={() => setTrView(t)} />)}
              </ul>
            </MoreList>
          </Surface>
        )}
      </Section>

      <Section order={5} title="آخر القرارات" lead={recent.length ? undefined : "تظهر هنا الفواتير بعد اعتمادها أو إعادتها أو رفضها."}>
        {recent.length > 0 && (
          <Surface>
            <ul className="m-0 p-0 list-none flex flex-col">
              {recent.slice(0, 3).map((i) => <InvoiceRow key={i.id} i={i} onOpen={() => setView(i)} meta={meta(i)} />)}
            </ul>
            <MoreList count={recent.length - 3}>
              <ul className="m-0 p-0 list-none flex flex-col">
                {recent.slice(3).map((i) => <InvoiceRow key={i.id} i={i} onOpen={() => setView(i)} meta={meta(i)} />)}
              </ul>
            </MoreList>
          </Surface>
        )}
      </Section>

      {reports}

      {view && (
        <InvoiceView inv={view} remaining={remaining[view.line_id]} canDecide={canInv(view)} mine={false} showProject pending={pending} error={error}
          onClose={() => { setError(null); setView(null); }}
          onDecide={(d, note) => start(async () => {
            setError(null);
            const r = await decideInvoice(view.project_id, view.id, d, note);
            if (!r.ok) return setError(r.error);
            setView(null);
            router.refresh();
          })}
          onCancel={() => {}} onEdit={() => {}} />
      )}
      {trView && (
        <TransferView t={trView} me={userId} pending={pending} error={error} onClose={close(() => setTrView(null))}
          onAnswer={(a, note) => run(() => answerCustody(trView.project_id, trView.id, a, note), () => setTrView(null))}
          onCancel={() => run(() => cancelCustody(trView.project_id, trView.id), () => setTrView(null))} />
      )}
      {settle && (
        <SettleDialog a={settle} pending={pending} error={error} onClose={close(() => setSettle(null))}
          onSettle={(ret, note) => run(() => settleCustody(settle.holder_id, settle.project_id, settle.balance < 0 ? "0" : ret, note), () => setSettle(null))} />
      )}
      {sendDlg && (
        <SendDialog sources={[{ key: "o", source: "org", fromProject: null, label: "الخزينة", available: null }]} recipients={recipients}
          project={null} projectLabel="عهدة المرحلة لقائدها" pending={pending} error={error}
          onClose={close(() => setSendDlg(false))} onSend={(fd) => run(async () => (await stageLarge(fd, "custody").then((e) => e && { ok: false, error: e })) || sendCustody(fd), () => setSendDlg(false))} />
      )}
    </div>
  );
}

const people = (n: number) => (n === 1 ? "لشخص واحد" : n === 2 ? "لشخصين" : `لـ ${n} أشخاص`);

function reasonOf(i: Invoice, rem: number | undefined) {
  if (i.kind === "none") return "بدون فاتورة";
  if (!i.file_path) return "بلا صورة";
  if ((rem ?? 0) < 0) return "تتجاوز بندها";
  return "عليها ملاحظة";
}

