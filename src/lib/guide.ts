/**
 * دليل المنظومة: يُقرأ من content/guide.md (المصدر الوحيد للنص).
 * كل ميزة جديدة يُضاف شرحها هناك بنفس الشكل: «## قسم» أو «### جزء»، وفيه «**كيف:**» و«**لماذا:**».
 */

export type GuidePart = { id: string; title: string; body: string };
export type GuideSection = GuidePart & { parts: GuidePart[] };

/** معرّفات ثابتة للروابط (#…) حسب بداية العنوان، حتى لا تنكسر إذا تغيّر الترتيب */
const IDS: [string, string][] = [
  ["مقدمة", "intro"],
  ["الأدوار", "roles"],
  ["لوحتي", "home"],
  ["المقترح", "proposals"],
  ["التخطيط", "planning"],
  ["المالية", "finance"],
  ["التسجيل", "registration"],
  ["التنفيذ", "execution"],
  ["اجتماعات الفريق", "meetings"],
  ["شاشة المشرف", "attendance"],
  ["مهام اللجان", "committees"],
  ["المواد الإعلامية", "media"],
  ["سجل التغييرات", "changes"],
  ["الإغلاق", "closing"],
  ["التقييم الختامي", "evaluation"],
  ["التقرير الختامي", "report"],
  ["طلب الإغلاق", "close"],
  ["الأرشيف", "archive"],
  ["المعرفة والتقويم", "knowledge"],
  ["المعرفة", "recs"],
  ["التقويم العام", "calendar"],
  ["مقارنة المواسم", "seasons"],
  ["الإعدادات وزر", "settings-and-suggest"],
  ["الإعدادات", "settings"],
  ["زر «اقترح»", "suggest"],
  ["القواعد الثابتة", "rules"],
];

function idFor(title: string, used: Set<string>, n: number) {
  const hit = IDS.find(([p]) => title.startsWith(p))?.[1];
  const id = hit && !used.has(hit) ? hit : `part-${n}`;
  used.add(id);
  return id;
}

export function parseGuide(md: string): { title: string; sections: GuideSection[] } {
  const lines = md.replace(/\r/g, "").split("\n");
  let title = "دليل منظومة عنان";
  const sections: GuideSection[] = [];
  const used = new Set<string>();
  let cur: GuidePart | null = null;
  let n = 0;
  for (const line of lines) {
    if (line.startsWith("# ")) { title = line.slice(2).trim(); continue; }
    const h2 = line.startsWith("## ");
    const h3 = line.startsWith("### ");
    if (h2 || h3) {
      const t = line.replace(/^#+\s*/, "").trim();
      const part = { id: idFor(t, used, n++), title: t, body: "" };
      if (h2) { const s = { ...part, parts: [] }; sections.push(s); cur = s; }
      else if (sections.length) { sections[sections.length - 1].parts.push(part); cur = part; }
      continue;
    }
    if (cur) cur.body += line + "\n";
  }
  const trim = (p: GuidePart) => { p.body = p.body.trim(); };
  sections.forEach((s) => { trim(s); s.parts.forEach(trim); });
  return { title, sections };
}

/** فقرات مفصولة بسطر فارغ */
const chunks = (body: string) => body.split(/\n\s*\n/).map((c) => c.trim()).filter(Boolean);

/** مقطع «لماذا» من نص القسم: الفقرة التي تبدأ بـ«**لماذا:**» وقائمتها إن وُجدت */
export function whyOf(body: string): string | null {
  const cs = chunks(body);
  const i = cs.findIndex((c) => c.startsWith("**لماذا:**"));
  if (i < 0) return null;
  const rest = cs[i].replace(/^\*\*لماذا:\*\*\s*/, "");
  if (rest) return rest;
  return cs[i + 1] && /^(-|\d+\.)\s/.test(cs[i + 1]) ? cs[i + 1] : null;
}

/** أول فقرة عادية (تعريف القسم) */
export const leadOf = (body: string) => chunks(body).find((c) => !c.startsWith("**") && !/^(-|\d+\.|\|)\s?/.test(c)) ?? null;

export type HelpNote = { id: string; title: string; lead: string | null; why: { title?: string; md: string }[] };

/** أي قسم من الدليل يشرح هذه الصفحة */
export function helpIdFor(pathname: string): string {
  const p = pathname.replace(/\/+$/, "") || "/";
  const project = p.match(/^\/projects\/(?!proposals)[^/]+(?:\/([^/]+))?/);
  if (project) {
    const tab = project[1] ?? "";
    const byTab: Record<string, string> = {
      "": "proposals", card: "registration", stages: "proposals", team: "planning", schedule: "planning",
      tasks: "home", meetings: "meetings", participants: "registration", attendance: "attendance",
      budget: "finance", needs: "planning", media: "media", changes: "changes", closing: "closing",
      committees: "committees",
    };
    return byTab[tab] ?? "proposals";
  }
  const top: [string, string][] = [
    ["/projects", "proposals"], ["/tasks", "home"], ["/calendar", "calendar"], ["/participants", "registration"],
    ["/finance", "finance"], ["/needs", "planning"], ["/media", "media"], ["/knowledge", "knowledge"],
    ["/people", "roles"], ["/settings", "settings"], ["/suggestions", "suggest"], ["/guide", "intro"],
  ];
  return top.find(([pre]) => p === pre || p.startsWith(pre + "/"))?.[1] ?? "home";
}

/** ملاحظة المساعدة: «لماذا» القسم، وإن لم يكن له (قسم يجمع أجزاء) فـ«لماذا» كل جزء فيه بعنوانه */
export function helpNote(sections: GuideSection[], id: string): HelpNote | null {
  for (const s of sections) {
    const hit = s.id === id ? s : s.parts.find((p) => p.id === id);
    if (!hit) continue;
    const own = whyOf(hit.body);
    const why = own ? [{ md: own }]
      : hit === s ? s.parts.flatMap((p) => { const w = whyOf(p.body); return w ? [{ title: p.title, md: w }] : []; })
      : [];
    return { id: hit.id, title: hit.title, lead: leadOf(hit.body), why };
  }
  return null;
}

/** نص القسم بدون مقطع «لماذا»، ومقطع «لماذا» وحده، لعرضه في صندوق مميز */
export function splitWhy(body: string): { how: string; why: string | null } {
  const cs = chunks(body);
  const i = cs.findIndex((c) => c.startsWith("**لماذا:**"));
  if (i < 0) return { how: body, why: null };
  const why = whyOf(body);
  const drop = cs[i].replace(/^\*\*لماذا:\*\*\s*/, "") ? 1 : why ? 2 : 1;
  return { how: [...cs.slice(0, i), ...cs.slice(i + drop)].join("\n\n"), why };
}

/** للبحث: بلا تشكيل، وتوحيد الألف والتاء المربوطة والياء */
export const normalizeAr = (s: string) =>
  s.replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\*\*/g, "").toLowerCase();
