"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { CoreMark, OptMark } from "@/components/settings/form";
import { PlanItemBody, type Sources } from "@/components/plans/PlanItemDialog";
import { missingCore, type PartDef, type PlanData, type PlanItem } from "@/lib/plans";

export type PlannerMeeting = { id: string; date: string };
export type Draft = { id: string | null; title: string; data: PlanData };

/**
 * «خطة اللقاءات»: جزء مرتبط باللقاءات (مثل خطة الجلسات) يُبنى في نافذة واحدة.
 * تبدأ بقائمة كل اللقاءات وعناوينها، وكل لقاء صفحة يتنقل بينها بالسابق والتالي.
 */
export function MeetingPlanner({
  part, meetings, items, sources, editable, pending, onClose, onSave, initialMeeting, onPage,
}: {
  part: PartDef;
  meetings: PlannerMeeting[];
  items: PlanItem[];
  sources: Sources;
  editable: boolean;
  pending: boolean;
  onClose: () => void;
  /** يحفظ عناصر اللقاءات التي تغيّرت */
  onSave: (changes: { meeting: string; items: Draft[] }[]) => void;
  initialMeeting?: number | null;
  /** يُبلَّغ بالصفحة الحالية (لتبقى بعد الحفظ وإعادة التحميل) */
  onPage?: (n: number | null) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft[]>>(() =>
    Object.fromEntries(meetings.map((m) => [m.id, items.filter((i) => i.meeting_id === m.id)
      .map((i) => ({ id: i.id, title: i.title, data: i.data }))])));
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [page, setPageState] = useState<number | null>(initialMeeting ?? null);
  const setPage = (n: number | null) => { setPageState(n); onPage?.(n); };

  const upd = (mid: string, fn: (list: Draft[]) => Draft[]) => {
    setDrafts((d) => ({ ...d, [mid]: fn(d[mid] ?? []) }));
    setDirty((s) => new Set(s).add(mid));
  };
  const setTitleAt = (mid: string, k: number, t: string) =>
    upd(mid, (l) => (l.length > k ? l.map((x, j) => (j === k ? { ...x, title: t } : x)) : [...l, { id: null, title: t, data: {} }]));

  const statusOf = (mid: string) => {
    const list = (drafts[mid] ?? []).filter((x) => x.title.trim());
    if (list.length === 0) return { tone: "neutral" as const, label: "لم تبدأ" };
    const miss = list.flatMap((x) => missingCore(part, { title: x.title, meeting_id: mid, data: x.data }));
    return miss.length ? { tone: "warning" as const, label: `ينقص ${miss.length}` } : { tone: "success" as const, label: "جاهزة" };
  };
  const ready = meetings.filter((m) => statusOf(m.id).tone === "success").length;
  const save = () => onSave([...dirty].map((mid) => ({ meeting: mid, items: (drafts[mid] ?? []).filter((x) => x.id || x.title.trim()) })));

  const m = page !== null ? meetings[page] : null;

  return (
    <Modal
      open
      onClose={onClose}
      title={part.label}
      subtitle={`${meetings.length} لقاءات · جاهز ${ready} من ${meetings.length}`}
      icon="calendar"
      size="lg"
      footer={
        <div className="flex gap-2 w-full justify-between items-center">
          {m ? (
            <Button variant="ghost" onClick={() => setPage(null)}>
              <Icon name="menu" size={16} />
              <span className="max-sm:sr-only">كل اللقاءات</span>
            </Button>
          ) : <span />}
          <span className="flex gap-2">
            {editable && <Button variant="ghost" onClick={save} disabled={pending || dirty.size === 0}>حفظ</Button>}
            {m && page! < meetings.length - 1 ? (
              <Button onClick={() => setPage(page! + 1)}>
                اللقاء التالي
                <Icon name="forward" size={16} />
              </Button>
            ) : (
              <Button onClick={() => { if (editable && dirty.size) save(); onClose(); }} disabled={pending}>
                {editable ? "حفظ وإغلاق" : "إغلاق"}
              </Button>
            )}
          </span>
        </div>
      }
    >
      {!m ? (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-[14px] text-muted leading-6">
            اكتب {part.titleLabel} لكل لقاء هنا مباشرة، ثم افتح أي لقاء لتكمل تفاصيله.
          </p>
          <ol className="m-0 p-0 list-none flex flex-col gap-2">
            {meetings.map((mt, k) => {
              const st = statusOf(mt.id);
              const list = drafts[mt.id] ?? [];
              return (
                <li key={mt.id} className="rounded-[16px] border border-line bg-card p-3 flex items-center gap-3">
                  <span aria-hidden className="w-9 h-9 rounded-[12px] bg-accent text-on-accent font-display font-bold text-[16px] inline-flex items-center justify-center flex-none">
                    {k + 1}
                  </span>
                  <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                      {mt.date}
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {list.length > 1 && <span>· {list.length} {part.itemLabel === "جلسة" ? "جلسات" : "عناصر"}</span>}
                    </span>
                    <input
                      value={list[0]?.title ?? ""}
                      onChange={(e) => setTitleAt(mt.id, 0, e.target.value)}
                      disabled={!editable}
                      placeholder={`${part.titleLabel}…`}
                      aria-label={`${part.titleLabel}: اللقاء ${k + 1}`}
                      maxLength={200}
                      className="w-full min-h-10 px-3 rounded-[12px] border border-transparent bg-page font-[inherit] text-[16px] font-semibold text-navy placeholder:font-normal placeholder:text-muted hover:border-line focus:outline-none focus:border-primary-soft focus:bg-card"
                    />
                  </div>
                  <button type="button" onClick={() => setPage(k)} aria-label={`فتح اللقاء ${k + 1}`}
                    className="w-11 h-11 rounded-full inline-flex items-center justify-center text-navy bg-surface-2 hover:bg-soft border-0 cursor-pointer flex-none">
                    <Icon name="forward" size={20} />
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <MeetingPage
          key={m.id}
          part={part}
          n={page! + 1}
          total={meetings.length}
          meeting={m}
          list={drafts[m.id] ?? []}
          setList={(fn) => upd(m.id, fn)}
          sources={sources}
          editable={editable}
          onPrev={page! > 0 ? () => setPage(page! - 1) : undefined}
          onNext={page! < meetings.length - 1 ? () => setPage(page! + 1) : undefined}
        />
      )}
    </Modal>
  );
}

function MeetingPage({ part, n, total, meeting, list, setList, sources, editable, onPrev, onNext }: {
  part: PartDef; n: number; total: number; meeting: PlannerMeeting;
  list: Draft[]; setList: (fn: (l: Draft[]) => Draft[]) => void;
  sources: Sources; editable: boolean; onPrev?: () => void; onNext?: () => void;
}) {
  const rows = list.length ? list : [{ id: null, title: "", data: {} }];
  const put = (k: number, d: Partial<Draft>) =>
    setList((l) => { const base = l.length ? l : rows; return base.map((x, j) => (j === k ? { ...x, ...d } : x)); });
  const arrow = "w-11 h-11 rounded-full inline-flex items-center justify-center border border-line bg-card text-navy cursor-pointer disabled:opacity-35 disabled:cursor-default";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 rounded-[16px] bg-page p-2">
        <button type="button" className={arrow} onClick={onPrev} disabled={!onPrev} aria-label="اللقاء السابق">
          <Icon name="back" size={20} />
        </button>
        <div className="flex-1 min-w-0 flex items-center justify-center gap-2.5">
          <span aria-hidden className="w-8 h-8 rounded-[12px] bg-accent text-on-accent font-display font-bold text-[15px] inline-flex items-center justify-center flex-none">{n}</span>
          <span className="flex flex-col min-w-0">
            <b className="font-display text-[16px] text-navy">اللقاء {n} من {total}</b>
            <span className="text-[13px] text-muted">{meeting.date}</span>
          </span>
        </div>
        <button type="button" className={arrow} onClick={onNext} disabled={!onNext} aria-label="اللقاء التالي">
          <Icon name="forward" size={20} />
        </button>
      </div>

      {editable && (
        <p className="m-0 flex items-center gap-2 text-[13px] text-muted">
          <span className="inline-flex items-center gap-2"><CoreMark /> أساسي</span>
          <span className="inline-flex items-center gap-2 ms-3"><OptMark /> اختياري، تحت «تفاصيل إضافية»</span>
        </p>
      )}

      {rows.map((d, k) => (
        <div key={k} className={rows.length > 1 ? "rounded-[16px] border border-line p-3 flex flex-col gap-3" : ""}>
          {rows.length > 1 && (
            <div className="flex items-center justify-between">
              <b className="text-[14px] text-navy">{part.itemLabel} {k + 1}</b>
              {editable && (
                <button type="button" onClick={() => setList((l) => l.filter((_, j) => j !== k))} aria-label={`حذف ${part.itemLabel} ${k + 1}`}
                  className="w-10 h-10 rounded-[12px] inline-flex items-center justify-center text-muted hover:text-danger hover:bg-page border-0 bg-transparent cursor-pointer">
                  <Icon name="trash" size={18} />
                </button>
              )}
            </div>
          )}
          <PlanItemBody part={part} meetings={[]} sources={sources} editable={editable} hideMeeting hideLegend
            title={d.title} setTitle={(t) => put(k, { title: t })}
            meeting="" setMeeting={() => {}}
            vals={d.data} set={(key, v) => {
              const nd = { ...d.data };
              if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) delete nd[key]; else nd[key] = v;
              put(k, { data: nd });
            }} />
        </div>
      ))}

      {editable && (
        <span>
          <Button variant="ghost" onClick={() => setList((l) => [...(l.length ? l : rows), { id: null, title: "", data: {} }])}>
            <Icon name="plus" size={16} />
            {part.itemLabel} أخرى في هذا اللقاء
          </Button>
        </span>
      )}
    </div>
  );
}
