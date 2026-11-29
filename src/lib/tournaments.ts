/** البطولات: الأنظمة، وجدول الترتيب، وأسماء الأدوار، والمتأهلون من المجموعات. */

export const TOUR_FORMATS = ["خروج المغلوب", "دوري", "مجموعات ثم خروج المغلوب"];
export type TourMode = "ko" | "league" | "group";
export const modeOf = (format: string | undefined): TourMode =>
  format === "دوري" ? "league" : format === "مجموعات ثم خروج المغلوب" ? "group" : "ko";

export type Match = {
  id: string;
  stage: TourMode;
  grp: number | null;
  round: number;
  slot: number;
  home: string | null;
  away: string | null;
  home_score: number | null;
  away_score: number | null;
  meeting_id: string | null;
};
export type Standing = { team: string; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number };

export const LETTERS = ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح"];
export const played = (m: Match) => m.home_score !== null && m.away_score !== null;

/** نقاط الفوز والتعادل من بيانات البطولة (الافتراضي 3 و1) */
export function tourPoints(data: Record<string, unknown>) {
  const n = (v: unknown, d: number) => (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
  return { win: n(data.win_pts, 3), draw: n(data.draw_pts, 1) };
}

/** الترتيب: النقاط، ثم فارق الأهداف، ثم الأهداف، ثم المواجهة لا تُحسب (للبساطة) فالاسم */
export function standings(teams: string[], matches: Match[], pts = { win: 3, draw: 1 }): Standing[] {
  const t = new Map(teams.map((x) => [x, { team: x, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
  for (const m of matches) {
    if (!played(m) || !m.home || !m.away) continue;
    const a = t.get(m.home), b = t.get(m.away);
    if (!a || !b) continue;
    const x = m.home_score!, y = m.away_score!;
    a.p++; b.p++; a.gf += x; a.ga += y; b.gf += y; b.ga += x;
    if (x > y) { a.w++; b.l++; a.pts += pts.win; }
    else if (x < y) { b.w++; a.l++; b.pts += pts.win; }
    else { a.d++; b.d++; a.pts += pts.draw; b.pts += pts.draw; }
  }
  return [...t.values()].sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.team.localeCompare(b.team, "ar"));
}

/** ترتيب القرعة المعتاد (مطابق للقاعدة): لثمانية [1،8،4،5،2،7،3،6] */
export function seedOrder(size: number): number[] {
  let s = [1, 2];
  while (s.length < size) {
    const m = s.length * 2;
    s = s.flatMap((v) => [v, m + 1 - v]);
  }
  return s;
}

export function roundName(matchesInRound: number, round: number) {
  return matchesInRound === 1 ? "النهائي" : matchesInRound === 2 ? "نصف النهائي" : matchesInRound === 4 ? "ربع النهائي"
    : matchesInRound === 8 ? "دور الـ16" : matchesInRound === 16 ? "دور الـ32" : `الدور ${round}`;
}

/** فرق كل مجموعة من مبارياتها (بترتيب ظهورها) */
export function groupTeams(matches: Match[]): Map<number, string[]> {
  const g = new Map<number, string[]>();
  for (const m of matches) {
    if (m.stage !== "group" || !m.grp) continue;
    const l = g.get(m.grp) ?? [];
    for (const x of [m.home, m.away]) if (x && !l.includes(x)) l.push(x);
    g.set(m.grp, l);
  }
  return new Map([...g.entries()].sort((a, b) => a[0] - b[0]));
}

/**
 * المتأهلون لخروج المغلوب بترتيب التصنيف: أوائل المجموعات ثم الثواني،
 * مرتبين بحيث لا يلتقي فريقان من مجموعة واحدة في الدور الأول ما أمكن.
 */
export function qualifiers(tables: Standing[][]): string[] {
  const firsts = tables.map((t) => t[0]?.team).filter(Boolean) as string[];
  const seconds = tables.map((t, i) => ({ team: t[1]?.team, g: i })).filter((x) => x.team) as { team: string; g: number }[];
  const all = firsts.length + seconds.length;
  if (all < 2) return firsts;
  let size = 2;
  while (size < all) size *= 2;
  const order = seedOrder(size);
  // أزواج الدور الأول بأرقام التصنيف
  const pairs: [number, number][] = [];
  for (let i = 0; i < order.length; i += 2) pairs.push([order[i], order[i + 1]]);
  const clash = (perm: { team: string; g: number }[]) => pairs.some(([a, b]) => {
    const gOf = (s: number) => (s <= firsts.length ? s - 1 : s - firsts.length <= perm.length ? perm[s - firsts.length - 1].g : -1 - s);
    return a <= all && b <= all && gOf(a) === gOf(b);
  });
  let best = seconds;
  const tryPerm = (rest: typeof seconds, acc: typeof seconds): boolean => {
    if (!rest.length) { if (!clash(acc)) { best = acc; return true; } return false; }
    return rest.some((x, i) => tryPerm([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, x]));
  };
  if (seconds.length <= 8) tryPerm(seconds, []);
  return [...firsts, ...best.map((x) => x.team)];
}
