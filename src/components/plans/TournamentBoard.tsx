"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Input, Select } from "@/components/settings/form";
import { PrintHeader } from "@/components/export/PrintFrame";
import { ExportButton } from "@/components/export/ExportButton";
import { formatDate } from "@/lib/format";
import { dayName } from "@/lib/schedule";
import type { PlanItem } from "@/lib/plans";
import {
  LETTERS, groupTeams, modeOf, played, roundName, standings, tourPoints, type Match, type Standing,
} from "@/lib/tournaments";
import { generateFixtures, recordMatch, swapTeams } from "@/app/(app)/projects/[id]/committees/[committee]/tournament/actions";

type Meeting = { id: string; meeting_date: string };

export function TournamentBoard({ projectId, projectName, item, matches, meetings, canWrite }: {
  projectId: string;
  projectName: string;
  item: PlanItem;
  matches: Match[];
  meetings: Meeting[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const d = item.data as Record<string, unknown>;
  const teams = (Array.isArray(d.team_names) ? (d.team_names as string[]) : []).map((t) => t.trim()).filter(Boolean);
  const format = typeof d.format === "string" && d.format ? d.format : "خروج المغلوب";
  const mode = modeOf(format);
  const pts = tourPoints(d);
  const main = matches.filter((m) => m.stage === mode);
  const ko = matches.filter((m) => m.stage === "ko");
  const mainStarted = main.some(played);
  const koStarted = ko.some(played);
  const fixtureTeams = new Set(main.flatMap((m) => [m.home, m.away]).filter(Boolean) as string[]);
  const teamsChanged = main.length > 0 && mode !== "ko" && (teams.length !== fixtureTeams.size || teams.some((t) => !fixtureTeams.has(t)));
  const [scoreDlg, setScoreDlg] = useState<{ m: Match; no: number } | null>(null);
  const [swap, setSwap] = useState(false);
  const [swapSel, setSwapSel] = useState<string | null>(null);
  const [regen, setRegen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      setNotice(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });

  const n = teams.length;
  const nGroups = n >= 8 ? Math.ceil(n / 4) : 2;
  const preview =
    mode === "league" ? `${(n * (n - 1)) / 2} مباراة دوري`
      : mode === "group" ? `${nGroups} مجموعات (دوري من دور واحد داخل كل مجموعة) ثم خروج المغلوب لأول وثاني كل مجموعة`
        : `${Math.max(n - 1, 0)} مباراة خروج المغلوب`;
  const meta = [d.game, format, `${n} ${n >= 3 && n <= 10 ? "فرق" : "فريقاً"}`, d.span].filter((x) => typeof x === "string" && x).join(" · ");
  const status = matches.length === 0 ? { t: "لم تبدأ", tone: "neutral" as const }
    : matches.every(played) && (mode !== "group" || ko.length > 0) ? { t: "انتهت", tone: "success" as const }
      : matches.some(played) ? { t: "جارية", tone: "info" as const } : { t: "الجدول جاهز", tone: "info" as const };
  const champion = (() => {
    if (mode === "league") return main.length && main.every(played) ? standings(teams, main, pts)[0]?.team : null;
    const f = ko.find((m) => m.round === Math.max(...ko.map((x) => x.round)));
    return f && played(f) ? (f.home_score! > f.away_score! ? f.home : f.away) : null;
  })();

  const genMain = () => run(() => generateFixtures(projectId, item.id, mode), () => { setRegen(false); setSwap(false); });
  const pickSwap = (team: string) => {
    if (!swapSel) return setSwapSel(team);
    if (swapSel === team) return setSwapSel(null);
    const a = swapSel;
    setSwapSel(null);
    run(() => swapTeams(projectId, item.id, a, team));
  };

  return (
    <>
      <div className="no-print rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-wrap items-center gap-3">
        <Link href={`/projects/${projectId}/committees/sports`} aria-label="رجوع إلى اللجنة الرياضية"
          className="w-10 h-10 rounded-[12px] inline-flex items-center justify-center text-navy hover:bg-page">
          <Icon name="back" size={22} />
        </Link>
        <span className="w-10 h-10 rounded-[12px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
          <Icon name="flag" size={22} />
        </span>
        <span className="flex-1 min-w-[180px] flex flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-display font-semibold text-[18px]">{item.title}</span>
            <Badge tone={status.tone}>{status.t}</Badge>
          </span>
          <span className="text-[13px] text-muted">{meta}</span>
        </span>
        {matches.length > 0 && <ExportButton />}
      </div>
      <PrintHeader title={`${item.title} · ${projectName}`} />

      <FormError error={error} />
      {notice && (
        <div role="status" className="rounded-[12px] bg-success-bg text-success p-3 text-[14px] flex items-center gap-2">
          <Icon name="success" size={18} />
          {notice}
        </div>
      )}
      {champion && (
        <div className="rounded-[24px] bg-success-bg text-success p-4 flex items-center gap-3 print-flat">
          <Icon name="trophy" size={22} />
          <span className="font-display font-semibold text-[17px]">البطل: {champion}</span>
        </div>
      )}

      {n < 2 ? (
        <Card>
          <CardTitle>
            <Icon name="users" size={22} className="text-blue" />
            الفرق
          </CardTitle>
          <div className="rounded-[12px] bg-blue-tint p-4 text-[14px] flex gap-2">
            <Icon name="info" size={18} className="text-blue" />
            أضف أسماء الفرق (فريقين على الأقل) في تفاصيل البطولة من خطة اللجنة الرياضية، ثم ارجع هنا لإنشاء جدول المباريات.
          </div>
        </Card>
      ) : main.length === 0 || regen ? (
        <Card className="no-print">
          <CardTitle>
            <Icon name="calendar" size={22} className="text-blue" />
            جدول المباريات
          </CardTitle>
          <Caption>سيُنشأ تلقائياً: {preview} لـ{n} {n <= 10 ? "فرق" : "فريقاً"}. {mode !== "league" && "تقدر تبدّل المواجهات بعد الإنشاء."}</Caption>
          <div className="flex flex-wrap gap-2">
            {teams.map((t) => <span key={t} className="text-[13px] font-semibold bg-page rounded-full px-3 py-1">{t}</span>)}
          </div>
          {mode === "group" && n < 4 && <Caption>المجموعات تحتاج أربعة فرق على الأقل.</Caption>}
          {canWrite ? (
            <span className="flex flex-wrap gap-2">
              <Button disabled={pending || (mode === "group" && n < 4)} onClick={genMain}>
                <Icon name="plus" size={16} />
                {regen ? "إعادة إنشاء الجدول" : "إنشاء جدول المباريات"}
              </Button>
              {regen && <Button variant="ghost" onClick={() => setRegen(false)}>إلغاء</Button>}
            </span>
          ) : <Caption>ينشئ الجدول أعضاء اللجنة الرياضية.</Caption>}
        </Card>
      ) : (
        <>
          {canWrite && (teamsChanged || !mainStarted) && (
            <div className="no-print rounded-[12px] border border-line bg-surface p-3 flex flex-wrap items-center gap-3 text-[14px]">
              <Icon name={teamsChanged ? "warning" : "info"} size={18} className={teamsChanged ? "text-warning" : "text-blue"} />
              <span className="flex-1 min-w-[180px]">
                {teamsChanged
                  ? mainStarted ? "تغيّرت الفرق بعد بدء المباريات. الجدول الحالي يبقى كما هو." : "تغيّرت الفرق في تفاصيل البطولة. أعد إنشاء الجدول ليشملها."
                  : "لم تُسجَّل نتائج بعد، فتقدر تعيد إنشاء الجدول."}
              </span>
              {!mainStarted && <Button variant="ghost" onClick={() => setRegen(true)}>إعادة إنشاء الجدول</Button>}
            </div>
          )}

          {mode === "league" && (
            <>
              <Card className="print-flat">
                <CardTitle>
                  <Icon name="chart" size={22} className="text-blue" />
                  جدول الترتيب
                </CardTitle>
                <StandingsTable rows={standings(teams, main, pts)} />
                <Caption>الفوز {pts.win} نقاط، والتعادل {pts.draw}. الترتيب بالنقاط ثم فارق الأهداف.</Caption>
              </Card>
              <Fixtures matches={main} canWrite={canWrite} onOpen={(m) => setScoreDlg({ m, no: 0 })} meetings={meetings} />
            </>
          )}

          {mode === "group" && (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {[...groupTeams(main).entries()].map(([g, gt]) => {
                  const gm = main.filter((m) => m.grp === g);
                  return (
                    <Card key={g} className="print-flat">
                      <CardTitle>المجموعة {LETTERS[g - 1]}</CardTitle>
                      <StandingsTable rows={standings(gt, gm, pts)} compact qualify={2} />
                      <Caption>دوري من دور واحد داخل المجموعة · {gm.length} مباريات · يتأهل الأول والثاني</Caption>
                      <MatchList matches={gm} canWrite={canWrite} meetings={meetings} onOpen={(m) => setScoreDlg({ m, no: 0 })} />
                    </Card>
                  );
                })}
              </div>
              <Card className="print-flat">
                <CardTitle>
                  <Icon name="flag" size={22} className="text-blue" />
                  دور خروج المغلوب
                </CardTitle>
                {ko.length === 0 ? (
                  <Caption>
                    يتأهل الأول والثاني من كل مجموعة، ويُبنى جدول خروج المغلوب تلقائياً بعد آخر نتيجة في دور المجموعات
                    (أول {LETTERS[0]} ضد ثاني {LETTERS[1]}، وهكذا). بقي {main.filter((m) => !played(m)).length} مباريات.
                  </Caption>
                ) : (
                  <Bracket ko={ko} canWrite={canWrite} swap={swap} swapSel={swapSel} onPick={pickSwap} onOpen={(m, no) => setScoreDlg({ m, no })} />
                )}
                {canWrite && ko.length > 0 && !koStarted && (
                  <SwapBar swap={swap} swapSel={swapSel} onToggle={() => { setSwap(!swap); setSwapSel(null); }} />
                )}
              </Card>
            </>
          )}

          {mode === "ko" && (
            <Card className="print-flat">
              <CardTitle>
                <Icon name="flag" size={22} className="text-blue" />
                شجرة خروج المغلوب
              </CardTitle>
              <Bracket ko={ko} canWrite={canWrite} swap={swap} swapSel={swapSel} onPick={pickSwap} onOpen={(m, no) => setScoreDlg({ m, no })} />
              {canWrite && !koStarted && <SwapBar swap={swap} swapSel={swapSel} onToggle={() => { setSwap(!swap); setSwapSel(null); }} />}
              <Caption>الفائز يصعد للدور التالي تلقائياً. من لا خصم له يتأهل مباشرة.</Caption>
            </Card>
          )}
        </>
      )}

      {scoreDlg && (
        <ScoreDialog
          m={scoreDlg.m}
          meetings={meetings}
          pending={pending}
          onClose={() => setScoreDlg(null)}
          onSave={(h, a, meeting) => run(async () => {
            const r = await recordMatch(projectId, item.id, scoreDlg.m.id, h, a, meeting);
            if (r.ok && "built" in r && r.built) setNotice("انتهى دور المجموعات، وبُني جدول خروج المغلوب للمتأهلين.");
            return r;
          }, () => setScoreDlg(null))}
        />
      )}
    </>
  );
}

function SwapBar({ swap, swapSel, onToggle }: { swap: boolean; swapSel: string | null; onToggle: () => void }) {
  return (
    <div className="no-print flex flex-wrap items-center gap-3">
      <Button variant="ghost" onClick={onToggle}>
        <Icon name="edit" size={16} />
        {swap ? "إنهاء التبديل" : "تبديل المواجهات"}
      </Button>
      {swap && <span className="text-[13px] text-muted">{swapSel ? `اختر الفريق الذي تبدّله مع «${swapSel}».` : "اضغط على فريق في الدور الأول، ثم على الفريق الذي تريد تبديله معه."}</span>}
    </div>
  );
}

function StandingsTable({ rows, compact = false, qualify = 0 }: { rows: Standing[]; compact?: boolean; qualify?: number }) {
  const cols: [keyof Standing, string][] = compact ? [["p", "لعب"], ["pts", "النقاط"]]
    : [["p", "لعب"], ["w", "فاز"], ["d", "تعادل"], ["l", "خسر"], ["gf", "له"], ["ga", "عليه"], ["pts", "النقاط"]];
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[14px] whitespace-nowrap">
        <thead>
          <tr className="text-muted text-[13px] border-b-2 border-navy">
            <th className="p-2 text-start font-bold w-8">#</th>
            <th className="p-2 text-start font-bold">الفريق</th>
            {cols.map(([k, l]) => <th key={k} className="p-2 font-semibold text-center">{l}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.team} className={`border-t border-line ${i < qualify ? "bg-success-bg/60" : ""}`}>
              <td className="p-2 text-muted">{i + 1}</td>
              <td className="p-2 font-semibold whitespace-nowrap">{r.team}</td>
              {cols.map(([k]) => <td key={k} className={`p-2 text-center ${k === "pts" ? "font-bold" : ""}`}>{r[k]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const meetingTxt = (meetings: Meeting[], id: string | null) => {
  const k = meetings.findIndex((m) => m.id === id);
  return k >= 0 ? `اللقاء ${k + 1}` : null;
};

function MatchRow({ m, canWrite, meetings, onOpen }: { m: Match; canWrite: boolean; meetings: Meeting[]; onOpen: (m: Match) => void }) {
  const done = played(m);
  const where = meetingTxt(meetings, m.meeting_id);
  const body = (
    <>
      <span className="flex-1 text-end font-semibold">{m.home}</span>
      <span className={`min-w-[64px] text-center rounded-[12px] px-2 py-0.5 font-bold ${done ? "bg-navy text-white" : "bg-page text-muted"}`}>
        {done ? <span className="inline-flex gap-1.5"><span>{m.home_score}</span><span aria-hidden>-</span><span>{m.away_score}</span></span> : "ضد"}
      </span>
      <span className="flex-1 font-semibold">{m.away}</span>
      {where && <span className="basis-full text-center text-[12px] text-muted">{where}</span>}
    </>
  );
  return canWrite ? (
    <button type="button" onClick={() => onOpen(m)} aria-label={`نتيجة ${m.home} ضد ${m.away}`}
      className="w-full flex flex-wrap items-center gap-2 min-h-11 px-2 py-1.5 rounded-[12px] hover:bg-page text-[14px] cursor-pointer">
      {body}
    </button>
  ) : <div className="flex flex-wrap items-center gap-2 min-h-11 px-2 py-1.5 text-[14px]">{body}</div>;
}

function MatchList({ matches, canWrite, meetings, onOpen }: { matches: Match[]; canWrite: boolean; meetings: Meeting[]; onOpen: (m: Match) => void }) {
  const rounds = [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b);
  return (
    <div className="flex flex-col gap-3">
      {rounds.map((r) => (
        <div key={r} className="flex flex-col gap-1 break-inside-avoid">
          <span className="text-[13px] text-muted font-semibold">الجولة {r}</span>
          <ul className="flex flex-col divide-y divide-line border border-line rounded-[12px]">
            {matches.filter((m) => m.round === r).map((m) => (
              <li key={m.id}><MatchRow m={m} canWrite={canWrite} meetings={meetings} onOpen={onOpen} /></li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Fixtures({ matches, canWrite, meetings, onOpen }: { matches: Match[]; canWrite: boolean; meetings: Meeting[]; onOpen: (m: Match) => void }) {
  const left = matches.filter((m) => !played(m)).length;
  return (
    <Card className="print-flat">
      <CardTitle>
        <Icon name="calendar" size={22} className="text-blue" />
        المباريات
      </CardTitle>
      <Caption>{left ? `بقي ${left} من ${matches.length} مباراة.` : "لُعبت كل المباريات."} {canWrite && left ? "اضغط على المباراة لتسجيل نتيجتها." : ""}</Caption>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-4 gap-y-3">
        <MatchList matches={matches} canWrite={canWrite} meetings={meetings} onOpen={onOpen} />
      </div>
    </Card>
  );
}

function Bracket({ ko, canWrite, swap, swapSel, onPick, onOpen }: {
  ko: Match[]; canWrite: boolean; swap: boolean; swapSel: string | null; onPick: (t: string) => void; onOpen: (m: Match, no: number) => void;
}) {
  const rounds = [...new Set(ko.map((m) => m.round))].sort((a, b) => a - b);
  let no = 0;
  const numbered = rounds.map((r) => ko.filter((m) => m.round === r).sort((a, b) => a.slot - b.slot).map((m) => ({ m, no: ++no })));
  const feeder = (m: Match, side: "home" | "away") => {
    const prev = numbered[m.round - 2];
    if (!prev) return null;
    const src = prev.find((x) => x.m.slot === m.slot * 2 - (side === "home" ? 1 : 0));
    return src ? `الفائز من م${src.no}` : null;
  };
  return (
    <div className="flex gap-4 overflow-x-auto pb-2 print:overflow-visible print:flex-wrap">
      {numbered.map((list, ri) => (
        <div key={ri} className="flex-none w-[220px] flex flex-col gap-3">
          <span className="text-[13px] font-semibold text-muted">{roundName(list.length, rounds[ri])}</span>
          <div className="flex-1 flex flex-col justify-around gap-3">
            {list.map(({ m, no: k }) => {
              const bye = m.round === 1 && (!m.home || !m.away);
              const done = played(m);
              const win = done ? (m.home_score! > m.away_score! ? "home" : "away") : null;
              const ready = !!m.home && !!m.away;
              const side = (s: "home" | "away") => {
                const t = m[s];
                const sc = s === "home" ? m.home_score : m.away_score;
                const name = t ?? (bye ? "تأهل مباشر" : feeder(m, s) ?? "لم يتحدد");
                const cls = `flex items-center gap-2 min-h-10 px-2.5 text-[14px] ${t ? "font-semibold" : "text-muted"} ${win === s ? "bg-success-bg text-success" : ""}`;
                if (swap && m.round === 1 && t) {
                  return (
                    <button type="button" onClick={() => onPick(t)} aria-pressed={swapSel === t}
                      className={`${cls} w-full cursor-pointer text-start ${swapSel === t ? "outline-2 outline-blue -outline-offset-2 bg-blue-tint" : "hover:bg-page"}`}>
                      <span className="flex-1 truncate">{name}</span>
                    </button>
                  );
                }
                return (
                  <div className={cls}>
                    <span className="flex-1 truncate">{name}</span>
                    {done && <b>{sc}</b>}
                  </div>
                );
              };
              return (
                <div key={m.id} className="rounded-[12px] border border-line bg-surface overflow-hidden break-inside-avoid">
                  {side("home")}
                  <div className="border-t border-line" />
                  {side("away")}
                  <div className="flex items-center justify-between gap-2 border-t border-line bg-page px-2.5 min-h-9 text-[12px] text-muted">
                    <span>م{k} · {bye ? "بدون مباراة" : done ? "انتهت" : "لم تُلعب"}</span>
                    {canWrite && ready && !swap && (
                      <button type="button" onClick={() => onOpen(m, k)} className="no-print min-h-9 px-1 font-semibold text-blue cursor-pointer">
                        {done ? "تعديل النتيجة" : "تسجيل النتيجة"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function ScoreDialog({ m, meetings, pending, onClose, onSave }: {
  m: Match; meetings: Meeting[]; pending: boolean; onClose: () => void; onSave: (h: string, a: string, meeting: string | null) => void;
}) {
  const [h, setH] = useState(m.home_score?.toString() ?? "");
  const [a, setA] = useState(m.away_score?.toString() ?? "");
  const [meeting, setMeeting] = useState(m.meeting_id ?? "");
  const ko = m.stage === "ko";
  const draw = ko && h !== "" && h === a;
  return (
    <Modal open onClose={onClose} title="نتيجة المباراة" subtitle={`${m.home} ضد ${m.away}`} icon="flag"
      footer={
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={pending || h === "" || a === "" || draw} onClick={() => onSave(h, a, meeting || null)}>حفظ النتيجة</Button>
        </div>
      }>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label={m.home ?? ""}>
            <Input type="number" inputMode="numeric" min={0} max={999} value={h} onChange={(e) => setH(e.target.value)} />
          </Field>
          <Field label={m.away ?? ""}>
            <Input type="number" inputMode="numeric" min={0} max={999} value={a} onChange={(e) => setA(e.target.value)} />
          </Field>
        </div>
        {ko && <Caption>خروج المغلوب يحتاج فائزاً: عند التعادل اكتب النتيجة بعد الترجيح.</Caption>}
        <Field label="لُعبت في (اختياري)">
          <Select value={meeting} onChange={(e) => setMeeting(e.target.value)}>
            <option value="">بدون تحديد</option>
            {meetings.map((x, k) => <option key={x.id} value={x.id}>اللقاء {k + 1} · {dayName(x.meeting_date)} {formatDate(x.meeting_date)}</option>)}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

