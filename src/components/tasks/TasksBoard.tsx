"use client";

import type React from "react";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { TASK_STAGE_LABEL } from "@/lib/templates";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Caption } from "@/components/ui/Card";
import { Surface } from "@/components/ui/Section";
import { Field, FormError, Input, Select, Textarea } from "@/components/settings/form";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  ACTIONS,
  COMMITTEES,
  OUTPUTS,
  OUTPUT_ICON,
  OUTPUT_LABEL,
  URGENCY_DOT,
  URGENCY_LABEL,
  actionLabel,
  committeeIcon,
  committeeOf,
  dueText,
  taskState,
  urgency,
  type Committee,
  type Output,
  type OutputType,
  type TaskStatus,
  type Urgency,
} from "@/lib/team";
import type { Delivery, TaskRow } from "@/lib/data/tasks";
import { cancelTask, createTask, deliverTask, reviewTask } from "@/app/(app)/tasks/actions";

export type CreateScope = {
  projectId: string;
  /** يدير كل مهام المشروع (قائد المشروع، قائد المرحلة، مدير المشاريع) */
  all: boolean;
  /** اللجان التي يرأسها المستخدم (يدير مهامها فقط) */
  headOf: Committee[];
  active: Committee[];
  people: { id: string; name: string; committees: Committee[] }[];
};

type Props = {
  tasks: TaskRow[];
  deliveries: Record<string, Delivery[]>;
  me: string;
  today: string;
  /** المشاريع التي يعدّلها المستخدم (للتسليم نيابة والمراجعة والإلغاء) */
  editable: string[];
  /** مسؤول اللجنة: اللجان التي يرأسها في كل مشروع */
  heads: Record<string, Committee[]>;
  create?: CreateScope;
  showProject?: boolean;
  defaultMine?: boolean;
  openId?: string;
};

const ACTION_HREF: Record<string, (p: string, c: string | null) => string> = {
  "team.submit": (p) => `/projects/${p}/team`,
  "team.approve": (p) => `/projects/${p}/team`,
  "schedule.send": (p) => `/projects/${p}/schedule`,
  "committee.plan": (p, c) => (c && c !== "lead" ? `/projects/${p}/committees/${c}` : `/projects/${p}/team`),
  "design.request": (p, c) => (c && c !== "lead" ? `/projects/${p}/committees/${c}?sec=designs` : `/projects/${p}/needs`),
};

const STATUS_COLS: { key: TaskStatus; label: string }[] = [
  { key: "open", label: "قيد التنفيذ" },
  { key: "returned", label: "مُعادة للتعديل" },
  { key: "review", label: "بانتظار الاعتماد" },
  { key: "done", label: "مكتملة" },
];

export function TasksBoard(p: Props) {
  const router = useRouter();
  const [view, setView] = useState<"list" | "board">("list");
  const [q, setQ] = useState("");
  const [mine, setMine] = useState(!!p.defaultMine);
  const [fu, setFu] = useState<Urgency | "review" | null>(null);
  const [fc, setFc] = useState<string>("");
  const [fp, setFp] = useState<string>("");
  const [fs, setFs] = useState<string>("");
  const [open, setOpen] = useState<string | null>(p.openId ?? null);
  const [creating, setCreating] = useState(false);

  const [seenId, setSeenId] = useState(p.openId);
  if (seenId !== p.openId) {
    setSeenId(p.openId);
    setOpen(p.openId ?? null);
  }

  const urg = (t: TaskRow) => urgency(t.status, t.due_on, p.today);
  const people = useMemo(() => {
    const m = new Map<string, string>();
    p.tasks.forEach((t) => m.set(t.assignee_id, t.assignee?.full_name ?? ""));
    return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "ar"));
  }, [p.tasks]);

  const shown = p.tasks.filter(
    (t) =>
      (!q.trim() || t.title.includes(q.trim())) &&
      (!mine || t.assignee_id === p.me || t.reviewer_id === p.me) &&
      (!fc || (t.committee ?? "lead") === fc) &&
      (!fp || t.assignee_id === fp) &&
      (!fs || (t.stage ?? "") === fs) &&
      (!fu || (fu === "review" ? t.status === "review" && t.reviewer_id === p.me : urg(t) === fu)),
  );
  const count = (u: Urgency) => p.tasks.filter((t) => urg(t) === u && (!mine || t.assignee_id === p.me)).length;
  const toReview = p.tasks.filter((t) => t.status === "review" && t.reviewer_id === p.me).length;
  const stats: { key: Urgency | "review"; label: string; v: number; bg: string }[] = [
    { key: "late", label: "متأخرة", v: count("late"), bg: "bg-danger-bg text-danger" },
    { key: "today", label: "اليوم", v: count("today"), bg: "bg-[#fdebd9] text-navy" },
    { key: "week", label: "هذا الأسبوع", v: count("week"), bg: "bg-blue-tint text-blue" },
    { key: "review", label: "بانتظار اعتمادي", v: toReview, bg: "bg-warning-bg text-[#8f5a00]" },
  ];
  const anyFilter = q || mine !== !!p.defaultMine || fu || fc || fp || fs;
  const current = p.tasks.find((t) => t.id === open) ?? null;

  // «ابدأ بهذا»: أقرب مهامي المفتوحة موعداً (المتأخرة والمعادة أولاً)
  const next =
    !anyFilter && view === "list"
      ? p.tasks
          .filter((t) => t.assignee_id === p.me && (t.status === "open" || t.status === "returned"))
          .sort((x, y) => (x.status === "returned" ? -1 : 0) - (y.status === "returned" ? -1 : 0) || (x.due_on ?? "9999").localeCompare(y.due_on ?? "9999"))[0]
      : undefined;
  const nextUrgent = next && (next.status === "returned" || urg(next) === "late" || urg(next) === "today");

  return (
    <div className="flex flex-col gap-6">
      {/* ١. وين وصلنا: الأرقام، وكل رقم يفلتر القائمة */}
      <Surface className="py-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-3" role="group" aria-label="تصفية سريعة">
          {stats.map((s) => {
            const hot = s.v > 0 && (s.key === "late" || s.key === "review");
            const on = fu === s.key;
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={on}
                onClick={() => setFu(on ? null : s.key)}
                className={`text-start flex flex-col-reverse gap-0.5 px-3 py-1.5 rounded-[12px] cursor-pointer transition-colors sm:border-s sm:first:border-s-0 border-line ${
                  on ? "bg-blue-tint" : "hover:bg-soft"
                }`}
              >
                <span className={`text-[13px] ${on ? "text-blue font-semibold" : "text-muted"}`}>{s.label}</span>
                <span className={`font-display text-[32px] leading-[44px] font-bold ${hot ? "text-orange" : ""}`}>{s.v}</span>
              </button>
            );
          })}
        </div>
      </Surface>

      {/* ٢. وش المطلوب مني: أقرب مهمة كبيرة */}
      {next && (
        <button
          type="button"
          onClick={() => setOpen(next.id)}
          className={`motion-rise group motion-lift text-start cursor-pointer bg-surface rounded-[16px] shadow-[var(--shadow-card)] p-5 sm:p-6 flex flex-wrap items-center gap-4 border-s-4 ${nextUrgent ? "border-orange" : "border-blue"}`}
        >
          <span className="w-12 h-12 rounded-[14px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
            <Icon name={committeeIcon(next.committee)} size={24} />
          </span>
          <span className="flex-1 min-w-[200px] flex flex-col gap-1">
            <span className="text-[13px] font-semibold text-muted">ابدأ بهذه</span>
            <span className="font-display font-semibold text-[20px] leading-8">{next.title}</span>
            <span className="text-[13px] text-muted">
              {p.showProject && next.project ? `${next.project.name} · ` : ""}
              {committeeOf(next.committee)} · {next.status === "returned" ? "مُعادة للتعديل" : dueText(next.due_on, p.today)}
            </span>
          </span>
          <span className="inline-flex items-center gap-2 rounded-[12px] bg-blue text-white font-semibold text-[15px] min-h-11 px-5 group-hover:bg-[#2d539a]">
            {next.status === "returned" ? "تعديل وتسليم" : "فتح المهمة"}
            <Icon name="forward" size={18} />
          </span>
        </button>
      )}

      {/* أدوات العرض والتصفية: سطر هادئ بلا صندوق */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[12px] bg-[#e8eef8] p-1" role="group" aria-label="طريقة العرض">
            {(
              [
                ["list", "قائمة", "checklist"],
                ["board", "لوحة", "board"],
              ] as const
            ).map(([k, label, icon]) => (
              <button
                key={k}
                type="button"
                aria-pressed={view === k}
                onClick={() => setView(k)}
                className={`inline-flex items-center gap-1.5 min-h-9 px-3 rounded-[9px] text-[14px] cursor-pointer ${
                  view === k ? "bg-surface font-semibold shadow-[0_1px_2px_rgba(15,26,44,.08)]" : "text-muted"
                }`}
              >
                <Icon name={icon} size={16} />
                {label}
              </button>
            ))}
          </div>
          <div className="flex-1 min-w-[180px]">
            <Input type="search" placeholder="ابحث في المهام" aria-label="ابحث في المهام" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {p.create && (
            <Button onClick={() => setCreating(true)}>
              <Icon name="plus" size={18} />
              مهمة جديدة
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="اللجنة" value={fc} onChange={(e) => setFc(e.target.value)} className="min-h-10 px-2 rounded-[10px] border border-line bg-surface text-[14px]">
            <option value="">كل اللجان</option>
            <option value="lead">قيادة المشروع</option>
            {COMMITTEES.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </select>
          <select aria-label="المرحلة" value={fs} onChange={(e) => setFs(e.target.value)} className="min-h-10 px-2 rounded-[10px] border border-line bg-surface text-[14px]">
            <option value="">كل المراحل</option>
            {Object.entries(TASK_STAGE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <select aria-label="المسؤول" value={fp} onChange={(e) => setFp(e.target.value)} className="min-h-10 px-2 rounded-[10px] border border-line bg-surface text-[14px] max-w-[200px]">
            <option value="">كل المسؤولين</option>
            {people.map((x) => (
              <option key={x.id} value={x.id}>{x.name}</option>
            ))}
          </select>
          <button
            type="button"
            aria-pressed={mine}
            onClick={() => setMine(!mine)}
            className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-full text-[14px] font-semibold border cursor-pointer ${
              mine ? "bg-blue text-white border-blue" : "bg-surface border-line"
            }`}
          >
            {mine && <Icon name="check" size={16} />}
            مهامي فقط
          </button>
          {anyFilter && (
            <button
              type="button"
              onClick={() => {
                setQ("");
                setMine(!!p.defaultMine);
                setFu(null);
                setFc("");
                setFp("");
                setFs("");
              }}
              className="min-h-10 px-2 text-[14px] text-blue font-semibold cursor-pointer"
            >
              مسح الفلاتر
            </button>
          )}
          <span className="ms-auto text-[13px] text-muted">
            {shown.length} من {p.tasks.length} مهمة
          </span>
        </div>
      </div>

      {/* ٣. التفاصيل: المهام حسب قربها، والمكتملة مطويّة */}
      {shown.length === 0 ? (
        <Surface className="py-5">
          <Caption>{p.tasks.length === 0 ? "لا مهام بعد. ستظهر هنا مهامك ومهام فريقك." : "لا مهام بهذه الفلاتر."}</Caption>
        </Surface>
      ) : view === "list" ? (
        (["late", "today", "week", "later", "done"] as Urgency[]).map((u, i) => {
          const rows = shown.filter((t) => urg(t) === u);
          if (!rows.length) return null;
          const head = (
            <>
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: URGENCY_DOT[u] }} aria-hidden />
              {URGENCY_LABEL[u]}
              <span className="text-muted font-normal">({rows.length})</span>
            </>
          );
          const list = (
            <Surface>
              <ul className="m-0 p-0 list-none flex flex-col">
                {rows.map((t) => (
                  <Row key={t.id} t={t} today={p.today} showProject={p.showProject} onOpen={() => setOpen(t.id)} />
                ))}
              </ul>
            </Surface>
          );
          return u === "done" && fu === null ? (
            <details key={u} className="group flex flex-col gap-2 motion-rise" style={{ "--i": i } as React.CSSProperties}>
              <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer min-h-10 px-1 flex items-center gap-2 text-[15px] font-semibold">
                {head}
                <span className="text-[13px] text-blue font-semibold group-open:hidden">عرض</span>
                <span className="text-[13px] text-blue font-semibold hidden group-open:inline">إخفاء</span>
              </summary>
              <div className="motion-open mt-2">{list}</div>
            </details>
          ) : (
            <section key={u} className="flex flex-col gap-2 motion-rise" style={{ "--i": i } as React.CSSProperties}>
              <h2 className="m-0 px-1 flex items-center gap-2 text-[15px] font-semibold">{head}</h2>
              {list}
            </section>
          );
        })
      ) : (
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 tabs:grid-cols-4 items-start">
          {STATUS_COLS.map((c) => {
            const rows = shown.filter((t) => t.status === c.key);
            return (
              <section key={c.key} className="rounded-[16px] bg-[#e8eef8] p-2.5 flex flex-col gap-2 min-w-0">
                <h2 className="m-0 px-1 text-[14px] font-semibold flex justify-between">
                  {c.label}
                  <span className="text-muted">{rows.length}</span>
                </h2>
                {rows.map((t) => (
                  <BoardCard key={t.id} t={t} today={p.today} showProject={p.showProject} onOpen={() => setOpen(t.id)} />
                ))}
                {rows.length === 0 && <span className="px-1 pb-1 text-[13px] text-muted">لا شيء هنا.</span>}
              </section>
            );
          })}
        </div>
      )}

      {current && (
        <TaskDialog
          t={current}
          deliveries={p.deliveries[current.id] ?? []}
          me={p.me}
          today={p.today}
          canEdit={p.editable.includes(current.project_id)}
          isHead={!!current.committee && (p.heads[current.project_id] ?? []).includes(current.committee)}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            router.refresh();
          }}
        />
      )}
      {creating && p.create && (
        <NewTaskDialog
          scope={p.create}
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function Row({ t, today, showProject, onOpen }: { t: TaskRow; today: string; showProject?: boolean; onOpen: () => void }) {
  const st = taskState(t.status, t.due_on, today);
  const main = t.outputs[0]?.type ?? "text";
  return (
    <li className="border-t border-line first:border-t-0 flex flex-col">
      <button type="button" onClick={onOpen} className="text-start flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3 min-h-14 cursor-pointer transition-colors hover:bg-soft rounded-[12px] -mx-3 px-3">
        <span className="w-9 h-9 rounded-[10px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
          <Icon name={committeeIcon(t.committee)} size={18} />
        </span>
        <span className="flex-1 min-w-[180px] flex flex-col">
          <span className="font-semibold text-[15px]">{t.title}</span>
          <span className="text-[13px] text-muted">
            {showProject && t.project ? `${t.project.name} · ` : ""}
            {committeeOf(t.committee)}
            {t.stage ? ` · ${TASK_STAGE_LABEL[t.stage]}` : ""} · {t.assignee?.full_name}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-[13px] text-muted">
          <Icon name={OUTPUT_ICON[main]} size={16} />
          {t.outputs.map((o) => OUTPUT_LABEL[o.type]).join(" + ")}
        </span>
        <Badge tone={st.tone}>{st.label}</Badge>
        <span className="text-[13px] text-muted min-w-[72px] text-end">{t.status === "done" ? "مكتملة" : dueText(t.due_on, today)}</span>
      </button>
    </li>
  );
}

function BoardCard({ t, today, showProject, onOpen }: { t: TaskRow; today: string; showProject?: boolean; onOpen: () => void }) {
  const st = taskState(t.status, t.due_on, today);
  return (
    <button type="button" onClick={onOpen} className="text-start rounded-[12px] bg-surface p-3 flex flex-col gap-1.5 cursor-pointer shadow-[0_1px_2px_rgba(15,26,44,.06)] hover:-translate-y-px transition-transform">
      <span className="font-semibold text-[14px]">{t.title}</span>
      <span className="text-[12.5px] text-muted">
        {showProject && t.project ? `${t.project.name} · ` : ""}
        {committeeOf(t.committee)}
        {t.stage ? ` · ${TASK_STAGE_LABEL[t.stage]}` : ""} · {t.assignee?.full_name}
      </span>
      <span className="flex flex-wrap items-center gap-2">
        <Badge tone={st.tone}>{st.label}</Badge>
        <span className="text-[12.5px] text-muted">{t.status === "done" ? "" : dueText(t.due_on, today)}</span>
      </span>
    </button>
  );
}

function useAction(onDone: () => void) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      onDone();
    });
  return { pending, error, go };
}

function TaskDialog({
  t,
  deliveries,
  me,
  today,
  canEdit,
  isHead,
  onClose,
  onDone,
}: {
  t: TaskRow;
  deliveries: Delivery[];
  me: string;
  today: string;
  canEdit: boolean;
  isHead: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { pending, error, go } = useAction(onDone);
  const st = taskState(t.status, t.due_on, today);
  const isAction = t.outputs.some((o) => o.type === "action");
  const canDeliver = (t.status === "open" || t.status === "returned") && !isAction && (t.assignee_id === me || canEdit);
  const canReview = t.status === "review" && (t.reviewer_id === me || (canEdit && t.assignee_id !== me));
  const canCancel = (canEdit || isHead) && t.status !== "done";
  const [vals, setVals] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File[]>>({});
  const [note, setNote] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const ready = t.outputs.every((o) =>
    o.type === "check"
      ? vals.check === "confirmed"
      : o.type === "text"
        ? (vals.text ?? "").trim().length >= 2
        : o.type === "link"
          ? /^https?:\/\/\S+\.\S+/i.test(vals.link ?? "")
          : (files[o.type] ?? []).length > 0,
  );

  const deliver = () =>
    go(() => {
      const fd = new FormData();
      fd.set("project", t.project_id);
      fd.set("task", t.id);
      t.outputs.forEach((o) => {
        fd.append("types", o.type);
        if (o.type === "pdf" || o.type === "image" || o.type === "video") (files[o.type] ?? []).forEach((f) => fd.append(`file_${o.type}`, f));
        else fd.set(`value_${o.type}`, vals[o.type] ?? "");
      });
      return deliverTask(fd);
    });

  let footer = null;
  if (canDeliver)
    footer = (
      <>
        <Button variant="ghost" onClick={onClose}>إغلاق</Button>
        <Button disabled={pending || !ready} onClick={deliver}>
          <Icon name="send" size={18} />
          {pending ? "جارٍ التسليم…" : "تسليم المخرج"}
        </Button>
      </>
    );
  else if (canReview)
    footer = (
      <>
        <Button variant="ghost" disabled={pending || note.trim().length < 3} onClick={() => go(() => reviewTask(t.project_id, t.id, false, note))}>
          <Icon name="back" size={18} />
          إعادة للتعديل
        </Button>
        <Button disabled={pending} onClick={() => go(() => reviewTask(t.project_id, t.id, true, note))}>
          <Icon name="check" size={18} />
          {pending ? "جارٍ الحفظ…" : "قبول المخرج"}
        </Button>
      </>
    );

  return (
    <Modal open size="lg" onClose={onClose} icon={committeeIcon(t.committee)} title={t.title} subtitle={`${t.project?.name ? t.project.name + " · " : ""}${committeeOf(t.committee)}`} footer={footer}>
      <FormError error={error} />
      <div className="flex flex-wrap gap-2">
        <Badge tone={st.tone}>{st.label}</Badge>
        {t.status !== "done" && <Badge>{dueText(t.due_on, today)}</Badge>}
        {t.stage && <Badge tone="info">مرحلة {TASK_STAGE_LABEL[t.stage]}</Badge>}
      </div>
      <dl className="m-0 grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[14.5px]">
        <dt className="text-muted">المسؤول</dt>
        <dd className="m-0">{t.assignee?.full_name}</dd>
        <dt className="text-muted">الموعد</dt>
        <dd className="m-0">{t.due_on ? formatDate(t.due_on) : "بلا موعد"}</dd>
        <dt className="text-muted">المراجعة</dt>
        <dd className="m-0">{t.reviewer ? `يراجعه ${t.reviewer.full_name}` : "بلا مراجعة"}</dd>
        <dt className="text-muted">المخرج</dt>
        <dd className="m-0 flex flex-col gap-1">
          {t.outputs.map((o) => (
            <span key={o.type} className="inline-flex items-center gap-1.5">
              <Icon name={OUTPUT_ICON[o.type]} size={16} className="text-blue" />
              {OUTPUT_LABEL[o.type]}
              {o.note && <span className="text-muted">· {o.note}</span>}
            </span>
          ))}
        </dd>
      </dl>
      {t.description && <p className="m-0 text-[14.5px] whitespace-pre-line rounded-[12px] bg-page px-3.5 py-3">{t.description}</p>}

      {isAction && t.status !== "done" && (
        <div className="rounded-[12px] bg-blue-tint text-blue px-3.5 py-3 text-[14px] flex flex-wrap items-center gap-2">
          <Icon name="settings" size={18} />
          <span className="flex-1 min-w-[200px]">تُغلق تلقائياً حين يُنفَّذ الإجراء: «{actionLabel(t.action_key)}». لا أحد يضغط «تم».</span>
          {t.action_key && ACTION_HREF[t.action_key] && (
            <Link href={ACTION_HREF[t.action_key](t.project_id, t.committee)} className="font-semibold">الذهاب إليه</Link>
          )}
        </div>
      )}

      {canDeliver && (
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <span className="font-semibold text-[15px]">التسليم</span>
          {t.outputs.map((o) =>
            o.type === "text" ? (
              <Field key={o.type} label={o.note || "اكتب الناتج"}>
                <Textarea value={vals.text ?? ""} onChange={(e) => setVals((v) => ({ ...v, text: e.target.value }))} />
              </Field>
            ) : o.type === "link" ? (
              <Field key={o.type} label={o.note || "الرابط"}>
                <Input type="url" dir="ltr" placeholder="https://" value={vals.link ?? ""} onChange={(e) => setVals((v) => ({ ...v, link: e.target.value }))} />
              </Field>
            ) : o.type === "check" ? (
              <label key={o.type} className="flex items-center gap-2 min-h-11 text-[15px] cursor-pointer">
                <input type="checkbox" className="w-5 h-5 accent-[var(--color-blue)]" checked={vals.check === "confirmed"} onChange={(e) => setVals((v) => ({ ...v, check: e.target.checked ? "confirmed" : "" }))} />
                أؤكد أني نفّذتها
              </label>
            ) : (
              <Field key={o.type} label={o.note || `ارفع ${OUTPUT_LABEL[o.type]}`} hint="حتى 25 ميغابايت للملف.">
                <input
                  type="file"
                  multiple={o.type === "image"}
                  accept={o.type === "pdf" ? "application/pdf" : o.type === "image" ? "image/*" : "video/*"}
                  onChange={(e) => setFiles((f) => ({ ...f, [o.type]: Array.from(e.target.files ?? []) }))}
                  className="block w-full text-[14px] file:me-3 file:min-h-10 file:px-4 file:rounded-[10px] file:border file:border-line-strong file:bg-surface file:font-semibold file:text-navy file:cursor-pointer"
                />
              </Field>
            ),
          )}
          {t.reviewer && <Caption>بعد التسليم يراجعه {t.reviewer.full_name}، فيقبله أو يعيده بملاحظة.</Caption>}
        </div>
      )}

      {canReview && (
        <Field label="ملاحظتك" hint="مطلوبة عند الإعادة.">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      )}

      {deliveries.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <span className="font-semibold text-[15px]">التسليمات</span>
          {deliveries.map((d) => (
            <div key={d.id} className="rounded-[12px] border border-line p-3 flex flex-col gap-1.5 text-[14px]">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted text-[13px]">
                  {d.by?.full_name} · {formatDateTime(d.delivered_at)}
                </span>
                {d.review_status !== "none" && (
                  <Badge tone={d.review_status === "accepted" ? "success" : d.review_status === "returned" ? "danger" : "warning"}>
                    {d.review_status === "accepted" ? "قُبل" : d.review_status === "returned" ? "أُعيد" : "بانتظار المراجعة"}
                  </Badge>
                )}
              </span>
              {d.items.map((i, k) => (
                <span key={k} className="flex flex-col gap-0.5">
                  {i.type === "text" && <span className="whitespace-pre-line">{i.value}</span>}
                  {i.type === "link" && i.value && (
                    <a href={i.value} target="_blank" rel="noreferrer" dir="ltr" className="w-fit break-all">{i.value}</a>
                  )}
                  {i.type === "check" && <span className="inline-flex items-center gap-1 text-[#0d7a63]"><Icon name="check" size={16} />أكّد التنفيذ</span>}
                  {(i.urls ?? []).map((u, j) => (
                    <a key={j} href={u || undefined} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 w-fit">
                      <Icon name={OUTPUT_ICON[i.type as OutputType] ?? "link"} size={16} />
                      {i.names?.[j] ?? OUTPUT_LABEL[i.type as OutputType]}
                    </a>
                  ))}
                </span>
              ))}
              {d.review_note && <span className="text-[13px]">ملاحظة {d.rev?.full_name ?? "المراجع"}: {d.review_note}</span>}
            </div>
          ))}
        </div>
      )}
      {t.status === "done" && t.done_at && (
        <Caption>اكتملت {formatDateTime(t.done_at)}.</Caption>
      )}

      {canCancel && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          {confirmCancel ? (
            <>
              <span className="text-[14px]">إلغاء المهمة؟ تبقى في السجل.</span>
              <Button className="bg-danger! hover:bg-danger!" disabled={pending} onClick={() => go(() => cancelTask(t.project_id, t.id))}>
                تأكيد الإلغاء
              </Button>
              <Button variant="ghost" onClick={() => setConfirmCancel(false)}>تراجع</Button>
            </>
          ) : (
            <Button variant="link" className="text-muted! hover:text-danger! text-[13px]!" onClick={() => setConfirmCancel(true)}>
              <Icon name="trash" size={16} />
              إلغاء المهمة
            </Button>
          )}
        </div>
      )}
    </Modal>
  );
}

function NewTaskDialog({ scope, onClose, onDone }: { scope: CreateScope; onClose: () => void; onDone: () => void }) {
  const { pending, error, go } = useAction(onDone);
  const committees = scope.all ? scope.active : scope.headOf;
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [committee, setCommittee] = useState<Committee | "">(scope.all ? "" : (committees[0] ?? ""));
  const [assignee, setAssignee] = useState("");
  const [due, setDue] = useState("");
  const [outs, setOuts] = useState<Output[]>([{ type: "text" }]);
  const [action, setAction] = useState("");
  const [review, setReview] = useState(false);
  const isAction = outs.some((o) => o.type === "action");
  const toggle = (k: OutputType) => {
    const on = outs.some((o) => o.type === k);
    let n: Output[];
    if (on) n = outs.filter((o) => o.type !== k);
    else if (k === "check" || k === "action") n = [{ type: k }];
    else n = [...outs.filter((o) => o.type !== "check" && o.type !== "action"), { type: k }];
    setOuts(n.length ? n : [{ type: "text" }]);
  };
  const candidates = [...scope.people].sort(
    (a, b) => Number(!!committee && b.committees.includes(committee)) - Number(!!committee && a.committees.includes(committee)),
  );
  const ok = title.trim().length >= 3 && assignee && (!isAction || action);
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      icon="checklist"
      title="مهمة جديدة"
      subtitle="لكل مهمة مخرج واضح يثبت تنفيذها"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button
            disabled={pending || !ok}
            onClick={() =>
              go(() =>
                createTask({
                  project: scope.projectId,
                  title,
                  description: desc,
                  committee: committee || null,
                  assignee,
                  due: due || null,
                  outputs: outs,
                  action_key: isAction ? action : null,
                  review: review && !isAction,
                }),
              )
            }
          >
            <Icon name="plus" size={18} />
            {pending ? "جارٍ الإضافة…" : "إضافة المهمة"}
          </Button>
        </>
      }
    >
      <FormError error={error} />
      <Field label="المهمة">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="اللجنة">
          <Select value={committee} onChange={(e) => setCommittee(e.target.value as Committee | "")}>
            {scope.all && <option value="">قيادة المشروع</option>}
            {committees.map((c) => (
              <option key={c} value={c}>{COMMITTEES.find((x) => x.key === c)?.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="المسؤول عنها">
          <Select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">اختر</option>
            {candidates.map((x) => (
              <option key={x.id} value={x.id}>{x.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="آخر موعد (اختياري)">
          <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
      </div>
      <div role="group" aria-label="المخرج المطلوب" className="flex flex-col gap-2">
        <span className="text-[14px] font-semibold">المخرج المطلوب</span>
        <div className="flex flex-wrap gap-2">
          {OUTPUTS.map((o) => {
            const on = outs.some((x) => x.type === o.key);
            return (
              <button
                key={o.key}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(o.key)}
                className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-full text-[14px] font-semibold border cursor-pointer ${
                  on ? "bg-blue text-white border-blue" : "bg-surface border-line-strong"
                }`}
              >
                <Icon name={on ? "check" : o.icon} size={16} />
                {o.label}
              </button>
            );
          })}
        </div>
        <Caption>يجوز اختيار أكثر من نوع. «تأكيد فقط» و«إجراء في المنظومة» لا يُجمعان مع غيرهما.</Caption>
      </div>
      {isAction ? (
        <Field label="الإجراء الذي يُغلقها" hint="تُغلق المهمة تلقائياً حين يُنفَّذ.">
          <Select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">اختر الإجراء</option>
            {ACTIONS.map((a) => (
              <option key={a.key} value={a.key}>{a.label}{a.ready ? "" : " (يُفعَّل مع مرحلته)"}</option>
            ))}
          </Select>
        </Field>
      ) : (
        outs
          .filter((o) => o.type !== "check")
          .map((o) => (
            <Field key={o.type} label={`ملاحظة على «${OUTPUT_LABEL[o.type]}» (اختياري)`}>
              <Input
                placeholder={OUTPUTS.find((x) => x.key === o.type)?.hint}
                value={o.note ?? ""}
                onChange={(e) => setOuts((xs) => xs.map((x) => (x.type === o.type ? { ...x, note: e.target.value } : x)))}
              />
            </Field>
          ))
      )}
      {!isAction && (
        <label className="flex items-center gap-2 min-h-11 text-[15px] cursor-pointer">
          <input type="checkbox" className="w-5 h-5 accent-[var(--color-blue)]" checked={review} onChange={(e) => setReview(e.target.checked)} />
          تتطلب مراجعة قائد المشروع بعد التسليم
        </label>
      )}
      <Field label="تفاصيل (اختياري)">
        <Textarea value={desc} onChange={(e) => setDesc(e.target.value)} />
      </Field>
    </Modal>
  );
}
