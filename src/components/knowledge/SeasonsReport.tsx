"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Pill } from "@/components/ui/Pill";
import { SECTION_LABEL, STAGE_LABEL, type Section, type StageLevel } from "@/lib/roles";
import type { SeasonProject } from "@/lib/knowledge";

const STAGES: StageLevel[] = ["primary", "intermediate", "secondary"];
const stageShort = (s: StageLevel) => STAGE_LABEL[s].replace("المرحلة ", "");
const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};
const seriesKey = (p: SeasonProject) => `${p.type_name ?? "—"}|${p.stage_level}|${p.section}`;

type Row = { season: string; projects: number; participants: number; target: number; attendance: number | null; rating: number | null; spent: number | null; recs: number };

export function SeasonsReport({ seasons }: { seasons: SeasonProject[] }) {
  const sections = [...new Set(seasons.map((p) => p.section))] as Section[];
  const [section, setSection] = useState<Section | null>(null);
  const [stage, setStage] = useState<StageLevel | null>(null);
  const base = seasons.filter((p) => (!section || p.section === section) && (!stage || p.stage_level === stage));
  const finance = base.some((p) => p.spent_pct !== null);

  const rows: Row[] = useMemo(() => {
    const m = new Map<string, SeasonProject[]>();
    base.forEach((p) => m.set(p.season ?? "بلا موسم", [...(m.get(p.season ?? "بلا موسم") ?? []), p]));
    return [...m].map(([season, ps]) => ({
      season,
      projects: ps.length,
      participants: ps.reduce((a, p) => a + p.participants, 0),
      target: ps.reduce((a, p) => a + (p.target ?? 0), 0),
      attendance: avg(ps.map((p) => p.attendance)),
      rating: avg(ps.map((p) => p.rating)),
      spent: avg(ps.map((p) => p.spent_pct)),
      recs: ps.reduce((a, p) => a + p.recs, 0),
    })).sort((a, b) => b.season.localeCompare(a.season, "ar"));
  }, [base]);

  const series = useMemo(() => {
    const m = new Map<string, SeasonProject[]>();
    base.forEach((p) => m.set(seriesKey(p), [...(m.get(seriesKey(p)) ?? []), p]));
    return [...m].filter(([, ps]) => ps.length > 1)
      .map(([k, ps]) => ({ key: k, label: `${ps[0].type_name ?? "بلا نوع"} · ${stageShort(ps[0].stage_level)} · ${SECTION_LABEL[ps[0].section]}`,
        items: [...ps].sort((a, b) => (a.season ?? "").localeCompare(b.season ?? "", "ar") || (a.starts_on ?? "").localeCompare(b.starts_on ?? "")) }));
  }, [base]);
  const [pick, setPick] = useState<string | null>(null);
  const cur = series.find((s) => s.key === pick) ?? series[0];

  if (seasons.length === 0) {
    return (
      <div className="rounded-[16px] bg-surface shadow-[var(--shadow-card)] p-6 text-center text-[14px] text-muted">
        لا مشاريع بعد للمقارنة. تظهر هنا المشاريع الجارية والمغلقة موسماً بعد موسم.
      </div>
    );
  }
  const maxP = Math.max(1, ...rows.map((r) => Math.max(r.participants, r.target)));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        {sections.length > 1 && (
          <>
            <Pill on={section === null} onClick={() => setSection(null)}>كل الأقسام</Pill>
            {sections.map((s) => <Pill key={s} on={section === s} onClick={() => setSection(s)}>{SECTION_LABEL[s]}</Pill>)}
          </>
        )}
        <Pill on={stage === null} onClick={() => setStage(null)}>كل المراحل</Pill>
        {STAGES.map((s) => <Pill key={s} on={stage === s} onClick={() => setStage(s)}>{stageShort(s)}</Pill>)}
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-[18px] font-semibold flex items-center gap-2">
          <Icon name="chart" size={20} className="text-blue" />
          المواسم جنباً إلى جنب
        </h2>
        {rows.length === 0 ? (
          <p className="m-0 text-[14px] text-muted">لا مشاريع بهذه التصفية.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {rows.map((r) => (
              <div key={r.season} className="rounded-[16px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-3">
                <span className="flex items-center justify-between gap-2">
                  <b className="font-display text-[18px]">{r.season === "بلا موسم" ? r.season : `الموسم ${r.season}`}</b>
                  <Badge tone="neutral">{r.projects === 1 ? "مشروع واحد" : r.projects === 2 ? "مشروعان" : `${r.projects} مشاريع`}</Badge>
                </span>
                <span className="flex flex-col gap-1">
                  <span className="flex justify-between text-[13px]">
                    <span className="text-muted">المشاركون</span>
                    <b>{r.participants}{r.target ? ` من ${r.target}` : ""}</b>
                  </span>
                  <span className="h-2 rounded-full bg-page overflow-hidden relative" aria-hidden>
                    {r.target > 0 && <span className="absolute inset-y-0 start-0 bg-line" style={{ width: `${(r.target / maxP) * 100}%` }} />}
                    <span className="absolute inset-y-0 start-0 bg-blue rounded-full" style={{ width: `${(r.participants / maxP) * 100}%` }} />
                  </span>
                </span>
                <span className={`grid ${finance ? "grid-cols-4" : "grid-cols-3"} gap-2 text-center`}>
                  {([["الحضور", r.attendance !== null ? `${Math.round(r.attendance)}%` : "—"], ["الرضا", r.rating !== null ? String(r.rating) : "—"],
                    ...(finance ? [["الصرف", r.spent !== null ? `${Math.round(r.spent)}%` : "—"]] : []), ["توصيات", String(r.recs)]] as [string, string][]).map(([l, v]) => (
                    <span key={l} className="rounded-[10px] bg-page py-2 flex flex-col">
                      <b className="font-display text-[17px]">{v}</b>
                      <span className="text-[12px] text-muted">{l}</span>
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-[18px] font-semibold flex items-center gap-2">
          <Icon name="clock" size={20} className="text-blue" />
          البرنامج نفسه عبر المواسم
        </h2>
        {!cur ? (
          <p className="m-0 text-[14px] text-muted">يظهر هنا البرنامج المتكرر (نفس النوع والمرحلة والقسم) حين يكون له أكثر من موسم.</p>
        ) : (
          <>
            {series.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {series.map((s) => <Pill key={s.key} on={s.key === cur.key} onClick={() => setPick(s.key)}>{s.label}</Pill>)}
              </div>
            )}
            <div className="rounded-[16px] bg-surface shadow-[var(--shadow-card)] p-2 sm:p-4 flex flex-col">
              <p className="m-0 px-2 pb-2 text-[13px] text-muted">{cur.label}</p>
              {cur.items.map((p, i) => {
                const prev = i > 0 ? cur.items[i - 1] : null;
                return (
                  <Link key={p.id} href={p.status === "active" ? `/projects/${p.id}` : `/projects/${p.id}/closing?s=archive`}
                    className="border-t border-line first:border-t-0 px-2 py-3 flex flex-col gap-2 no-underline text-navy hover:text-navy">
                    <span className="flex items-center justify-between gap-2">
                      <b className="text-[15px]">{p.name}</b>
                      <span className="flex items-center gap-2">
                        {p.season && <span className="text-[13px] text-muted">الموسم {p.season}</span>}
                        {p.status === "active" && <Badge tone="info">جارٍ</Badge>}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                      <Metric label="المشاركون" v={p.participants} prev={prev?.participants ?? null} />
                      <Metric label="الحضور" v={p.attendance} prev={prev?.attendance ?? null} unit="%" />
                      <Metric label="الرضا" v={p.rating} prev={prev?.rating ?? null} />
                      {finance && <Metric label="الصرف" v={p.spent_pct} prev={prev?.spent_pct ?? null} unit="%" neutral />}
                      <span className="text-muted">لقاءات منفذة <b className="text-navy">{p.held} من {p.meetings}</b></span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function Metric({ label, v, prev, unit = "", neutral }: { label: string; v: number | null; prev: number | null; unit?: string; neutral?: boolean }) {
  const d = v !== null && prev !== null ? Math.round((v - prev) * 10) / 10 : null;
  return (
    <span className="text-muted inline-flex items-center gap-1">
      {label} <b className="text-navy">{v !== null ? `${v}${unit}` : "—"}</b>
      {d !== null && d !== 0 && (
        <span dir="ltr" className={`text-[12px] font-semibold ${neutral ? "text-muted" : d > 0 ? "text-success" : "text-danger"}`}>
          ({d > 0 ? "+" : "−"}{Math.abs(d)}{unit})
        </span>
      )}
    </span>
  );
}
