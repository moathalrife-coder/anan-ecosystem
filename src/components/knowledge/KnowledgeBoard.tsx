"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Modal } from "@/components/ui/Modal";
import { Field, FormError, Input, Select, Textarea } from "@/components/settings/form";
import { SECTION_LABEL, STAGE_LABEL, type IconName, type Section, type StageLevel } from "@/lib/roles";
import { formatDate } from "@/lib/format";
import { LIBRARIES, recSource, type KnowledgeRec, type LibraryEntry, type PastProject, type SeasonProject } from "@/lib/knowledge";
import { SeasonsReport } from "@/components/knowledge/SeasonsReport";
import { ThankButton } from "@/components/thanks/ThankButton";
import { addKnowledge, removeKnowledge, applyKnowledge } from "@/app/(app)/knowledge/actions";

type Props = {
  recs: KnowledgeRec[];
  past: PastProject[];
  seasons: SeasonProject[];
  libraries: LibraryEntry[];
  categories: string[];
  addSections: Section[];
  pmSections: Section[];
  myProjects: { id: string; name: string; section: Section }[];
  canPeople: boolean;
  canTemplates: boolean;
  initial: "recs" | "projects" | "seasons" | "libs";
  userId: string;
};

const STAGES: StageLevel[] = ["primary", "intermediate", "secondary"];
const stageShort = (s: StageLevel) => STAGE_LABEL[s].replace("المرحلة ", "");

export function KnowledgeBoard(p: Props) {
  const [sec, setSec] = useState(p.initial);
  const tabs: [Props["initial"], string, IconName][] = [["recs", "التوصيات", "idea"], ["projects", "المشاريع السابقة", "archive"], ["seasons", "مقارنة المواسم", "chart"], ["libs", "المكتبات والأدلة", "book"]];
  return (
    <div className="flex flex-col gap-6">
      <div role="tablist" aria-label="أقسام المعرفة" className="flex flex-wrap gap-1 bg-blue-tint rounded-[12px] p-1 self-start">
        {tabs.map(([k, label, icon]) => (
          <button key={k} type="button" role="tab" aria-selected={sec === k} onClick={() => setSec(k)}
            className={`inline-flex items-center gap-2 min-h-10 px-3.5 rounded-[9px] text-[14px] font-semibold cursor-pointer ${
              sec === k ? "bg-surface text-navy shadow-[0_1px_2px_rgba(15,26,44,.08)]" : "text-muted"}`}>
            <Icon name={icon} size={18} />
            {label}
          </button>
        ))}
      </div>
      {sec === "recs" ? <Recs {...p} /> : sec === "projects" ? <Past past={p.past} /> : sec === "seasons" ? <SeasonsReport seasons={p.seasons} /> : <Libs {...p} />}
    </div>
  );
}

// ---------------------------------------------------------------- التوصيات
function Recs(p: Props) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [stage, setStage] = useState<StageLevel | null>(null);
  const [open, setOpen] = useState<KnowledgeRec | null>(null);
  const [adding, setAdding] = useState(false);
  const shown = useMemo(() => {
    const t = q.trim();
    return p.recs.filter((r) =>
      (!t || r.body.includes(t) || (r.project_name ?? "").includes(t) || (r.context ?? "").includes(t)) &&
      (!cat || r.category === cat) && (!stage || r.stage_level === null || r.stage_level === stage));
  }, [p.recs, q, cat, stage]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[220px] max-w-[420px]">
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في التوصيات" aria-label="بحث" />
        </div>
        {p.addSections.length > 0 && (
          <Button onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} />
            إضافة توصية
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Pill on={cat === null} onClick={() => setCat(null)}>كل التصنيفات</Pill>
          {p.categories.map((c) => <Pill key={c} on={cat === c} onClick={() => setCat(cat === c ? null : c)}>{c}</Pill>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <Pill on={stage === null} onClick={() => setStage(null)}>كل المراحل</Pill>
          {STAGES.map((s) => <Pill key={s} on={stage === s} onClick={() => setStage(stage === s ? null : s)}>{stageShort(s)}</Pill>)}
        </div>
      </div>
      <p className="m-0 text-[13px] text-muted">{shown.length === 1 ? "توصية واحدة" : shown.length === 2 ? "توصيتان" : shown.length <= 10 ? `${shown.length} توصيات` : `${shown.length} توصية`} · الأكثر فائدة أولاً</p>
      {shown.length === 0 ? (
        <div className="rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-6 text-center text-[14px] text-muted">
          {p.recs.length === 0 ? "لا توصيات بعد. تصل هنا من محاضر الاجتماعات، أو يضيفها القادة." : "لا نتائج. جرّب كلمة أو تصنيفاً آخر."}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {shown.map((r) => (
            <button key={r.id} type="button" onClick={() => setOpen(r)}
              className="motion-lift text-start cursor-pointer rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-2 border-0">
              <span className="flex flex-wrap items-center gap-2">
                <Badge tone={r.category ? "info" : "neutral"}>{r.category ?? "غير مصنّفة"}</Badge>
                <Badge tone={r.uses ? "success" : "neutral"}>{r.uses ? helped(r.uses) : "جديدة"}</Badge>
              </span>
              <span className="text-[15px] leading-7 text-navy">{r.body}</span>
              <span className="text-[13px] text-muted">{recSource(r)}</span>
            </button>
          ))}
        </div>
      )}
      {open && <RecDialog rec={open} p={p} onClose={() => setOpen(null)} />}
      {adding && <AddDialog p={p} onClose={() => setAdding(false)} />}
    </>
  );
}

function RecDialog({ rec, p, onClose }: { rec: KnowledgeRec; p: Props; onClose: () => void }) {
  const router = useRouter();
  const projects = p.myProjects.filter((x) => x.section === rec.section);
  const [project, setProject] = useState(projects[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const canRemove = rec.source === "note" && (rec.mine || p.pmSections.includes(rec.section));
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after: () => void) => start(async () => {
    setError(null);
    const r = await fn();
    if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
    after();
    router.refresh();
  });
  return (
    <Modal open onClose={onClose} title="توصية" subtitle={rec.category ?? "غير مصنّفة"} icon="idea"
      footer={
        <>
          {canRemove && (
            <Button variant="ghost" disabled={pending} onClick={() => run(() => removeKnowledge(rec.id), onClose)}>
              <Icon name="trash" size={16} />
              حذف
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>إغلاق</Button>
        </>
      }>
      <FormError error={error} />
      <p className="m-0 text-[16px] leading-7">{rec.body}</p>
      {rec.context && <p className="m-0 text-[14px] text-muted">السياق: {rec.context}</p>}
      <p className="m-0 text-[13px] text-muted">
        {recSource(rec)} · {formatDate(rec.created_at)}
        {rec.stage_level ? ` · ${STAGE_LABEL[rec.stage_level]}` : ""}
        {rec.uses ? ` · ${helped(rec.uses)}` : ""}
      </p>
      {rec.author && (
        <div className="rounded-[12px] bg-blue-tint p-3 flex flex-wrap items-center gap-3">
          <Icon name="star" size={20} className="text-orange flex-none" />
          <span className="flex-1 min-w-0 text-[14.5px]"><span className="text-muted">صاحب الفكرة: </span><b>{rec.author}</b></span>
          <ThankButton kind="rec" id={rec.id} count={rec.thanks} thanked={rec.thanked} own={rec.mine} />
        </div>
      )}
      {rec.project_id && (
        <Link href={`/projects/${rec.project_id}/meetings`} className="text-[14px] font-semibold text-blue min-h-10 inline-flex items-center gap-1 self-start">
          فتح محاضر المشروع
          <Icon name="forward" size={14} />
        </Link>
      )}
      {done ? (
        <div className="rounded-[12px] bg-success-bg text-success p-3 text-[14px] flex gap-2">
          <Icon name="success" size={18} className="flex-none mt-0.5" />
          أُضيفت كمهمة «تأكيد فقط» لقائد المشروع.
        </div>
      ) : projects.length > 0 && (
        <div className="rounded-[12px] bg-page p-3 flex flex-col gap-3">
          <span className="text-[14px] font-semibold">استخدمها في مشروعي</span>
          <Field label="المشروع" hint="تُضاف مهمة «تأكيد فقط» لقائد المشروع، وتُحسب للتوصية.">
            <Select value={project} onChange={(e) => setProject(e.target.value)}>
              {projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </Select>
          </Field>
          <Button disabled={pending || !project} onClick={() => run(() => applyKnowledge(rec.id, project), () => setDone(true))}>
            <Icon name="plus" size={18} />
            إضافة للمشروع
          </Button>
        </div>
      )}
    </Modal>
  );
}

function AddDialog({ p, onClose }: { p: Props; onClose: () => void }) {
  const router = useRouter();
  const [section, setSection] = useState<Section>(p.addSections[0]);
  const [stage, setStage] = useState<StageLevel | null>(null);
  const [cat, setCat] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [ctx, setCtx] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal open onClose={onClose} title="إضافة توصية" subtitle="لقاعدة معرفة عنان" icon="idea"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={pending || body.trim().length < 3} onClick={() => start(async () => {
            setError(null);
            const r = await addKnowledge(section, stage, cat, body, ctx);
            if (!r.ok) return setError(r.error);
            onClose();
            router.refresh();
          })}>{pending ? "جارٍ الحفظ…" : "إضافة"}</Button>
        </>
      }>
      <FormError error={error} />
      <Field label="التوصية">
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={500} placeholder="مثال: حجز الحافلة قبل أسبوعين على الأقل" />
      </Field>
      <Field label="السياق (اختياري)" hint="ما الذي حدث وجعلها مهمة؟">
        <Textarea value={ctx} onChange={(e) => setCtx(e.target.value)} rows={2} maxLength={1000} />
      </Field>
      <div className="flex flex-col gap-2">
        <span className="text-[14px] font-semibold">التصنيف</span>
        <div className="flex flex-wrap gap-2">
          {p.categories.map((c) => <Pill key={c} on={cat === c} onClick={() => setCat(cat === c ? null : c)}>{c}</Pill>)}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-[14px] font-semibold">المرحلة</span>
        <div className="flex flex-wrap gap-2">
          <Pill on={stage === null} onClick={() => setStage(null)}>كل المراحل</Pill>
          {STAGES.map((s) => <Pill key={s} on={stage === s} onClick={() => setStage(s)}>{stageShort(s)}</Pill>)}
        </div>
      </div>
      {p.addSections.length > 1 && (
        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-semibold">القسم</span>
          <div className="flex flex-wrap gap-2">
            {p.addSections.map((s) => <Pill key={s} on={section === s} onClick={() => setSection(s)}>{SECTION_LABEL[s]}</Pill>)}
          </div>
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- المشاريع السابقة
function Past({ past }: { past: PastProject[] }) {
  const types = [...new Set(past.map((x) => x.type_name).filter(Boolean))] as string[];
  const [type, setType] = useState<string | null>(null);
  const shown = past.filter((x) => !type || x.type_name === type);
  if (past.length === 0) {
    return (
      <div className="rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-6 text-center text-[14px] text-muted">
        لا مشاريع مغلقة بعد. كل مشروع يُغلق يظهر هنا بأرشيفه.
      </div>
    );
  }
  return (
    <>
      {types.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <Pill on={type === null} onClick={() => setType(null)}>الكل</Pill>
          {types.map((t) => <Pill key={t} on={type === t} onClick={() => setType(t)}>{t}</Pill>)}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {shown.map((x) => (
          <Link key={x.id} href={`/projects/${x.id}/closing?s=archive`}
            className="motion-lift no-underline text-navy hover:text-navy rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-2">
            <span className="flex items-start justify-between gap-2">
              <b className="text-[16px]">{x.name}</b>
              {x.rating !== null && <Badge tone={x.rating >= 4.5 ? "success" : "neutral"}>رضا {x.rating}</Badge>}
            </span>
            <span className="text-[13px] text-muted">
              {[x.season ? `الموسم ${x.season}` : null, x.type_name, stageShort(x.stage_level), SECTION_LABEL[x.section]].filter(Boolean).join(" · ")}
            </span>
            <span className="grid grid-cols-3 gap-2 text-center">
              {([["المشاركون", String(x.participants)], ["الحضور", x.attendance !== null ? `${x.attendance}%` : "—"], ["توصيات", String(x.recs)]] as const).map(([l, v]) => (
                <span key={l} className="rounded-[10px] bg-page py-2 flex flex-col">
                  <b className="font-display text-[18px]">{v}</b>
                  <span className="text-[12px] text-muted">{l}</span>
                </span>
              ))}
            </span>
            <span className="text-[13px] text-blue font-semibold inline-flex items-center gap-1">
              {x.closed_at ? `أُغلق ${formatDate(x.closed_at)} · ` : ""}فتح الأرشيف
              <Icon name="forward" size={14} />
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- المكتبات والأدلة
const SCORE: Record<string, number> = { "أ": 4, "ب": 3, "ج": 2, "د": 1 };
const LETTER = ["", "د", "ج", "ب", "أ"];

function helped(n: number) {
  return n === 1 ? "أفادت مشروعاً" : n === 2 ? "أفادت مشروعين" : n <= 10 ? `أفادت ${n} مشاريع` : `أفادت ${n} مشروعاً`;
}

function libCount(n: number) {
  return n === 0 ? "فارغة حتى الآن" : n === 1 ? "عنصر واحد" : n === 2 ? "عنصران" : n <= 10 ? `${n} عناصر` : `${n} عنصراً`;
}

function Libs(p: Props) {
  const [open, setOpen] = useState<LibraryEntry["kind"] | null>(null);
  const lib = LIBRARIES.find((l) => l.kind === open);
  const entries = p.libraries.filter((e) => e.kind === open);
  const cards: { title: string; desc: string; icon: IconName; count: string; onClick?: () => void; href?: string }[] = [
    ...LIBRARIES.map((l) => ({
      title: l.title, desc: l.desc, icon: l.icon as IconName,
      count: libCount(p.libraries.filter((e) => e.kind === l.kind).length), onClick: () => setOpen(l.kind),
    })),
    ...(p.canPeople ? [{ title: "دليل المشرفين", desc: "المشرفون وتقييماتهم ومراحلهم المفضلة.", icon: "id-card" as IconName, count: "الأشخاص والفرق", href: "/people" }] : []),
    ...(p.canTemplates ? [{ title: "القوالب", desc: "فحص المواقع، وتوصيات الإعلامية، وتصنيفات المعرفة.", icon: "checklist" as IconName, count: "الإعدادات", href: "/settings/templates" }] : []),
  ];
  const cls = "motion-lift no-underline text-start cursor-pointer text-navy hover:text-navy rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-col gap-1.5 border-0";
  const inner = (c: (typeof cards)[number]) => (
    <>
      <span className="flex items-center gap-2 font-semibold text-[15px]">
        <Icon name={c.icon} size={18} className="text-blue" />
        {c.title}
      </span>
      <span className="text-[14px] text-muted">{c.desc}</span>
      <span className="text-[13px] text-blue font-semibold inline-flex items-center gap-1 mt-1">
        {c.count}
        <Icon name="forward" size={14} />
      </span>
    </>
  );
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {cards.map((c) => c.href
          ? <Link key={c.title} href={c.href} className={cls}>{inner(c)}</Link>
          : <button key={c.title} type="button" onClick={c.onClick} className={cls}>{inner(c)}</button>)}
      </div>
      {lib && (
        <Modal open onClose={() => setOpen(null)} title={lib.title} subtitle="تُضاف من خطط اللجان في المشاريع" icon={lib.icon}>
          {entries.length === 0 ? (
            <p className="m-0 text-[14px] text-muted">لا عناصر بعد.</p>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {entries.map((e) => {
                const avg = e.ratings.length ? Math.round(e.ratings.reduce((a, r) => a + (SCORE[r] ?? 0), 0) / e.ratings.length) : 0;
                return (
                  <li key={e.id} className="border-t border-line first:border-t-0 py-3 flex flex-wrap items-center gap-3">
                    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span className="text-[15px] break-words">{e.title}</span>
                      {e.by && <span className="text-[13px] text-muted">صاحب الفكرة: {e.by}</span>}
                    </span>
                    <Badge tone={avg >= 4 ? "success" : avg ? "neutral" : "neutral"}>
                      {avg ? `${LETTER[avg]} · ${e.ratings.length} تقييم` : "لم يُقيَّم"}
                    </Badge>
                    {e.by && <ThankButton kind="library" id={e.id} count={e.thanks} thanked={e.thanked} own={e.created_by === p.userId} />}
                  </li>
                );
              })}
            </ul>
          )}
        </Modal>
      )}
    </>
  );
}
