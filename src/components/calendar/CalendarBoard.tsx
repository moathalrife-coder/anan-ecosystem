"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Pill } from "@/components/ui/Pill";
import { SECTION_LABEL, type Section } from "@/lib/roles";
import {
  CAL_GROUPS, KIND_LABEL, MONTHS, WEEKDAYS, groupOf, monthRange, onDay, shiftMonth,
  type CalGroup, type CalItem,
} from "@/lib/calendar";

type Props = { month: string; today: string; items: CalItem[]; sections: Section[] };

const DOT: Record<CalGroup, string> = Object.fromEntries(CAL_GROUPS.map((g) => [g.key, g.dot])) as Record<CalGroup, string>;
const pad = (n: number) => String(n).padStart(2, "0");

function dayTitle(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function CalendarBoard({ month, today, items, sections }: Props) {
  const { y, mo, from } = monthRange(month);
  const [groups, setGroups] = useState<CalGroup[]>(CAL_GROUPS.map((g) => g.key));
  const [section, setSection] = useState<Section | null>(null);
  const [project, setProject] = useState("");
  const [view, setView] = useState<"month" | "list">("month");

  const projects = useMemo(() => {
    const m = new Map<string, string>();
    items.forEach((i) => { if (i.projectId && i.projectName) m.set(i.projectId, i.projectName); });
    return [...m].sort((a, b) => a[1].localeCompare(b[1], "ar"));
  }, [items]);

  const shown = items.filter((i) =>
    groups.includes(groupOf(i.kind)) &&
    (!section || i.section === null || i.section === section) &&
    (!project || i.projectId === null || i.projectId === project));

  const firstWithItems = shown.find((i) => i.date >= from)?.date;
  const [picked, setPicked] = useState<string | null>(null);
  const sel = picked ?? (today.startsWith(month) ? today : firstWithItems ?? from);

  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const lead = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: last }, (_, i) => `${month}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);

  const toggle = (g: CalGroup) => setGroups((cur) => cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]);
  const days = [...new Set(shown.filter((i) => (i.endDate ?? i.date) >= from).map((i) => (i.date < from ? from : i.date)).filter((d) => d.startsWith(month)))].sort();

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={`/calendar?m=${shiftMonth(month, -1)}`} aria-label="الشهر السابق"
            className="w-10 h-10 rounded-[12px] bg-surface shadow-[var(--shadow-card)] inline-flex items-center justify-center text-navy">
            <Icon name="back" size={20} />
          </Link>
          <h2 className="m-0 font-display text-[22px] min-w-[150px] text-center">{MONTHS[mo - 1]} {y}</h2>
          <Link href={`/calendar?m=${shiftMonth(month, 1)}`} aria-label="الشهر التالي"
            className="w-10 h-10 rounded-[12px] bg-surface shadow-[var(--shadow-card)] inline-flex items-center justify-center text-navy">
            <Icon name="forward" size={20} />
          </Link>
          {!today.startsWith(month) && (
            <Link href="/calendar" className="min-h-10 px-3 rounded-[12px] inline-flex items-center text-[14px] font-semibold text-blue no-underline">
              اليوم
            </Link>
          )}
        </div>
        <div className="flex gap-2">
          <Pill on={view === "month"} onClick={() => setView("month")}>الشهر</Pill>
          <Pill on={view === "list"} onClick={() => setView("list")}>قائمة</Pill>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          {CAL_GROUPS.map((g) => (
            <Pill key={g.key} on={groups.includes(g.key)} onClick={() => toggle(g.key)}>
              <span className={`w-2.5 h-2.5 rounded-full ${g.dot}`} aria-hidden />
              {g.label}
            </Pill>
          ))}
        </div>
        {(sections.length > 1 || projects.length > 1) && (
          <div className="flex flex-wrap items-center gap-2">
            {sections.length > 1 && (
              <>
                <Pill on={section === null} onClick={() => setSection(null)}>كل الأقسام</Pill>
                {sections.map((s) => <Pill key={s} on={section === s} onClick={() => setSection(s)}>{SECTION_LABEL[s]}</Pill>)}
              </>
            )}
            {projects.length > 1 && (
              <select value={project} onChange={(e) => setProject(e.target.value)} aria-label="المشروع"
                className="min-h-10 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-semibold text-navy max-w-full">
                <option value="">كل المشاريع</option>
                {projects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            )}
          </div>
        )}
      </div>

      {view === "month" ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-4 items-start">
          <div className="rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-2 sm:p-3">
            <div className="grid grid-cols-7 gap-1 mb-1">
              {WEEKDAYS.map((w) => (
                <span key={w} className="text-center text-[12px] text-muted font-semibold py-1">
                  <span className="sm:hidden">{w.replace("ال", "").slice(0, 2)}</span>
                  <span className="hidden sm:inline">{w}</span>
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((c, i) => {
                if (!c) return <span key={`x${i}`} />;
                const list = onDay(shown, c);
                const off = list.some((x) => x.kind === "holiday");
                const on = c === sel;
                const gs = [...new Set(list.map((x) => groupOf(x.kind)))];
                return (
                  <button key={c} type="button" onClick={() => setPicked(c)} aria-pressed={on}
                    aria-label={`${dayTitle(c)}${list.length ? `، ${list.length} أحداث` : ""}`}
                    className={`min-h-[52px] sm:min-h-[84px] rounded-[12px] p-1 sm:p-1.5 flex flex-col items-stretch gap-1 text-start cursor-pointer border ${
                      on ? "border-blue bg-blue-tint" : off ? "border-transparent bg-soft" : "border-transparent hover:bg-page"}`}>
                    <span className={`text-[13px] font-semibold self-start w-6 h-6 inline-flex items-center justify-center rounded-full ${
                      c === today ? "bg-navy text-white" : "text-navy"}`}>
                      {Number(c.slice(8))}
                    </span>
                    <span className="flex flex-wrap gap-1 sm:hidden">
                      {gs.map((g) => <span key={g} className={`w-1.5 h-1.5 rounded-full ${DOT[g]}`} />)}
                    </span>
                    <span className="hidden sm:flex flex-col gap-0.5 min-w-0">
                      {list.slice(0, 2).map((x) => (
                        <span key={x.id} className="flex items-center gap-1 min-w-0 text-[11px] text-navy">
                          <span className={`w-1.5 h-1.5 rounded-full flex-none ${DOT[groupOf(x.kind)]}`} />
                          <span className="truncate">{x.projectName ?? x.title}</span>
                        </span>
                      ))}
                      {list.length > 2 && <span dir="ltr" className="text-[11px] text-muted self-end">+{list.length - 2}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <DayPanel day={sel} list={onDay(shown, sel)} />
        </div>
      ) : days.length === 0 ? (
        <Empty />
      ) : (
        <div className="flex flex-col gap-3">
          {days.map((d) => <DayPanel key={d} day={d} list={startsOn(shown, d, from)} />)}
        </div>
      )}
    </div>
  );
}

/** في القائمة: الحدث الممتد يظهر مرة واحدة في أول يوم له داخل الشهر */
const startsOn = (items: CalItem[], day: string, from: string) => items.filter((i) => (i.endDate ?? i.date) >= from && (i.date < from ? from : i.date) === day);

const until = (d: string) => {
  const t = new Date(`${d}T12:00:00Z`);
  return `حتى ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
};

function Empty() {
  return (
    <div className="rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-6 text-center text-[14px] text-muted">
      لا أحداث في هذا الشهر بحسب التصفية.
    </div>
  );
}

function DayPanel({ day, list }: { day: string; list: CalItem[] }) {
  const busy = new Set(list.filter((x) => x.kind === "meeting").map((x) => x.projectId)).size;
  return (
    <section className="rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-3">
      <h3 className="m-0 text-[16px] font-semibold">{dayTitle(day)}</h3>
      {busy > 1 && (
        <p className="m-0 rounded-[12px] bg-blue-tint text-[13px] p-2.5 flex gap-2">
          <Icon name="info" size={16} className="flex-none mt-0.5 text-blue" />
          في هذا اليوم لقاءات {busy === 2 ? "لمشروعين" : `لـ ${busy} مشاريع`}. للعلم فقط، وليس تعارضاً.
        </p>
      )}
      {list.length === 0 ? (
        <p className="m-0 text-[14px] text-muted">لا أحداث في هذا اليوم.</p>
      ) : (
        <ul className="m-0 p-0 list-none flex flex-col">
          {list.map((x) => {
            const g = CAL_GROUPS.find((c) => c.key === groupOf(x.kind))!;
            const body = (
              <>
                <span className="w-9 h-9 rounded-[12px] bg-page inline-flex items-center justify-center flex-none relative">
                  <Icon name={g.icon} size={18} className="text-navy" />
                  <span className={`absolute -top-0.5 -start-0.5 w-2.5 h-2.5 rounded-full ${g.dot}`} />
                </span>
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="text-[15px] break-words">{x.title}</span>
                  <span className="text-[13px] text-muted">
                    {[KIND_LABEL[x.kind], x.endDate ? until(x.endDate) : null, x.time, x.kind === "team" ? x.projectName : null,
                      x.section ? SECTION_LABEL[x.section] : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {x.href && <Icon name="forward" size={16} className="text-blue flex-none mt-1" />}
              </>
            );
            return (
              <li key={x.id} className="border-t border-line first:border-t-0">
                {x.href ? (
                  <Link href={x.href} className="py-2.5 min-h-11 flex items-start gap-3 no-underline text-navy hover:text-navy">{body}</Link>
                ) : (
                  <div className="py-2.5 min-h-11 flex items-start gap-3">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
