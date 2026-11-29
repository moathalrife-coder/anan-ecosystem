"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { CountUp } from "@/components/ui/CountUp";
import { MoreList, Section, Surface } from "@/components/ui/Section";
import { FormError } from "@/components/settings/form";
import { formatDate, formatSAR } from "@/lib/format";
import { committeeOf } from "@/lib/team";
import { isClean, sum, type Invoice } from "@/lib/finance";
import { approveInvoices, decideInvoice } from "@/app/(app)/finance/actions";
import { InvoiceView } from "./InvoiceDialogs";
import { InvoiceRow } from "./BudgetBoard";

/** طابور المحاسب (شاشة قصصية): كم ينتظر، ثم ما ينتظر قرارك، ثم آخر القرارات */
export function InvoiceQueue({ queue, recent, remaining, canDecide, today }: {
  queue: Invoice[];
  recent: Invoice[];
  remaining: Record<string, number>;
  canDecide: boolean;
  today: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<Invoice | null>(null);
  const clean = useMemo(() => queue.filter((i) => isClean(i, remaining[i.line_id])), [queue, remaining]);
  const review = queue.filter((i) => !clean.includes(i));
  const [picked, setPicked] = useState<Set<string>>(() => new Set(clean.map((i) => i.id)));
  const chosen = clean.filter((i) => picked.has(i.id));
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
    { label: "بانتظار قرارك", v: queue.length, hot: queue.length > 0 },
    { label: "مبلغها (ر.س)", v: Math.round(sum(queue.map((i) => i.total))), money: true },
    { label: "سليمة للاعتماد الجماعي", v: clean.length },
    { label: "أقدم انتظار (يوم)", v: oldest, hot: oldest >= 3 },
  ];
  const meta = (i: Invoice) => [i.project_name, i.line?.name ?? committeeOf(i.committee), i.creator?.full_name].filter(Boolean).join(" · ");

  return (
    <div className="flex flex-col gap-8">
      <Section order={0} title="وين وصلنا" lead={queue.length ? `${queue.length} ${queue.length === 1 ? "فاتورة تنتظر" : "فواتير تنتظر"} القرار عبر المشاريع.` : "لا شيء ينتظر القرار الآن."}>
        <Surface className="py-5">
          <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 gap-y-4">
            {stats.map((s) => (
              <div key={s.label} className="flex flex-col-reverse gap-0.5 px-1 sm:border-s sm:first:border-s-0 border-line sm:ps-5 sm:first:ps-1">
                <dt className="text-[13px] text-muted">{s.label}</dt>
                <dd className={`m-0 font-display text-[32px] leading-[44px] font-bold ${s.hot ? "text-orange" : ""}`}>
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
                      {canDecide && (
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

      <Section order={2} title="آخر القرارات" lead={recent.length ? undefined : "تظهر هنا الفواتير بعد اعتمادها أو إعادتها أو رفضها."}>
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

      {view && (
        <InvoiceView inv={view} remaining={remaining[view.line_id]} canDecide={canDecide} mine={false} showProject pending={pending} error={error}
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
    </div>
  );
}

function reasonOf(i: Invoice, rem: number | undefined) {
  if (i.kind === "none") return "بدون فاتورة";
  if (!i.file_path) return "بلا صورة";
  if ((rem ?? 0) < 0) return "تتجاوز بندها";
  return "عليها ملاحظة";
}

