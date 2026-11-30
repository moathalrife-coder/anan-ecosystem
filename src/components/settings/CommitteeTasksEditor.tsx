"use client";

import { useState, useTransition } from "react";
import { Modal } from "@/components/ui/Modal";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Group, Input, Select, Textarea } from "./form";
import {
  applyCommitteeTemplates,
  deleteCommitteeTemplate,
  moveCommitteeTemplate,
  saveCommitteeTemplate,
} from "@/app/(app)/settings/actions";
import { COMMITTEES, OUTPUT_ICON, OUTPUT_LABEL, type Committee } from "@/lib/team";
import { COMMITTEE_STAGES, type CommitteeStage } from "@/lib/templates";

type TaskOutput = "check" | "text" | "image" | "video" | "pdf" | "link";
const OUTPUT_KEYS: TaskOutput[] = ["check", "text", "image", "pdf", "video", "link"];

export type CommitteeTemplate = {
  id: string;
  committee: Committee;
  stage: CommitteeStage;
  title: string;
  description: string | null;
  output: TaskOutput;
  days_before: number;
  per_meeting: boolean;
  sort: number;
  active: boolean;
};

const days = (n: number) => (n === 1 ? "بيوم" : n === 2 ? "بيومين" : `بـ${n}\u00a0${n <= 10 ? "أيام" : "يوماً"}`);
const before = (n: number, perMeeting: boolean) =>
  perMeeting ? (n === 0 ? "يوم اللقاء" : `قبل كل لقاء ${days(n)}`) : n === 0 ? "يوم بداية المشروع" : `قبل بداية المشروع ${days(n)}`;

export function CommitteeTasksEditor({ items, canEdit }: { items: CommitteeTemplate[]; canEdit: boolean }) {
  const [committee, setCommittee] = useState<Committee>(() => COMMITTEES.find((c) => items.some((i) => i.committee === c.key))?.key ?? COMMITTEES[0].key);
  const [editing, setEditing] = useState<CommitteeTemplate | { stage: CommitteeStage } | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const mine = items.filter((i) => i.committee === committee);

  return (
    <>
      <Card>
        <div className="flex flex-wrap justify-between items-center gap-2">
          <CardTitle>
            <Icon name="checklist" size={24} className="text-blue" />
            مهام اللجان
          </CardTitle>
          {canEdit && (
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  setNote(null);
                  const r = await applyCommitteeTemplates();
                  if (!r.ok) setError(r.error);
                  else setNote(r.added ? `أُضيفت ${r.added} مهمة للقاءات القادمة في المشاريع القائمة.` : "المشاريع القائمة محدّثة، لا مهام جديدة.");
                })
              }
            >
              <Icon name="send" size={18} />
              {pending ? "جارٍ التطبيق…" : "تطبيق على المشاريع القائمة"}
            </Button>
          )}
        </div>
        <Caption>
          لكل لجنة أربع مراحل: التخطيط (خطة اللجنة، قبل بداية المشروع بأسبوعين)، ثم الإعداد قبل بداية المشروع، ثم التنفيذ أثناء كل
          لقاء، ثم الإغلاق بعده. المهام تتولد بعد اعتماد الفريق لمسؤول اللجنة (أو قائد المشروع إن لم يكن لها مسؤول). وبنود خطة اللجنة
          المربوطة بلقاء تصير مهام تنفيذ تلقائياً عند اعتمادها.
        </Caption>
        <FormError error={error} />
        {note && (
          <div role="status" className="rounded-[12px] bg-success-bg text-success px-3.5 py-3 text-[14px]">
            {note}
          </div>
        )}
      </Card>

      <nav aria-label="اللجان" className="flex gap-2 overflow-x-auto pb-1 -mb-1">
        {COMMITTEES.map((c) => {
          const on = c.key === committee;
          const n = items.filter((i) => i.committee === c.key && i.active).length;
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={on}
              onClick={() => setCommittee(c.key)}
              className={`flex-none inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-full text-[14px] font-semibold border cursor-pointer ${
                on ? "bg-navy text-white border-navy" : "bg-surface text-navy border-line-strong"
              }`}
            >
              <Icon name={c.icon} size={16} />
              {c.short}
              <span className={`text-[12px] ${on ? "text-white/75" : "text-muted"}`}>{n}</span>
            </button>
          );
        })}
      </nav>

      {COMMITTEE_STAGES.map((st) => {
        const list = mine.filter((i) => i.stage === st.key).sort((a, b) => a.sort - b.sort);
        return (
          <Card key={st.key} label={st.label}>
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h3 className="m-0 text-[15px] font-semibold">
                {st.label} <span className="text-muted font-normal">· {st.when}</span>
              </h3>
              {canEdit && (
                <Button variant="ghost" onClick={() => setEditing({ stage: st.key })}>
                  <Icon name="plus" size={18} />
                  مهمة
                </Button>
              )}
            </div>
            {list.length === 0 && <Caption>لا مهام في هذه المرحلة.</Caption>}
            <ol className="m-0 p-0 list-none flex flex-col">
              {list.map((it, k) => (
                <li
                  key={it.id}
                  className={`flex items-center gap-3 py-2 border-t border-line first:border-t-0 ${it.active ? "" : "opacity-60"}`}
                >
                  <Icon name={OUTPUT_ICON[it.output]} size={18} className="text-muted flex-none" />
                  <button
                    type="button"
                    onClick={() => setEditing(it)}
                    className="flex-1 min-w-0 text-start bg-transparent border-0 cursor-pointer font-[inherit] text-navy p-0 text-[14.5px] min-h-10"
                  >
                    {it.title}
                    {it.stage === "prep" && (
                      <span className="block text-[12.5px] text-muted">
                        {it.per_meeting ? "تتكرر لكل لقاء" : "مرة للمشروع"} · {before(it.days_before, it.per_meeting)}
                      </span>
                    )}
                  </button>
                  {!it.active && <Badge tone="neutral">موقوفة</Badge>}
                  {canEdit && (
                    <span className="flex">
                      {([[-1, "up", "تحريك للأعلى", k === 0], [1, "down", "تحريك للأسفل", k === list.length - 1]] as const).map(
                        ([dir, icon, aria, disabled]) => (
                          <button
                            key={icon}
                            type="button"
                            aria-label={aria}
                            disabled={pending || disabled}
                            onClick={() =>
                              start(async () => {
                                setError(null);
                                const x = await moveCommitteeTemplate(it.id, dir);
                                if (!x.ok) setError(x.error);
                              })
                            }
                            className="w-10 h-10 rounded-[10px] inline-flex items-center justify-center text-muted hover:bg-soft disabled:opacity-30 cursor-pointer"
                          >
                            <Icon name={icon} size={18} />
                          </button>
                        ),
                      )}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </Card>
        );
      })}

      {editing && (
        <TemplateDialog
          committee={committee}
          item={"id" in editing ? editing : null}
          stage={editing.stage}
          canEdit={canEdit}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function TemplateDialog({
  committee,
  item,
  stage: initialStage,
  canEdit,
  onClose,
}: {
  committee: Committee;
  item: CommitteeTemplate | null;
  stage: CommitteeStage;
  canEdit: boolean;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [stage, setStage] = useState<CommitteeStage>(initialStage);
  const [output, setOutput] = useState<TaskOutput>(item?.output ?? "check");
  const [perMeeting, setPerMeeting] = useState(item?.per_meeting ?? false);
  const [dayCount, setDayCount] = useState(item?.days_before ?? 3);
  const [active, setActive] = useState(item?.active ?? true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const name = COMMITTEES.find((c) => c.key === committee)?.label;

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? "تعديل مهمة" : "مهمة جديدة"}
      subtitle={name}
      icon="checklist"
      footer={
        canEdit ? (
          <>
            {item && (
              <Button
                variant="ghost"
                disabled={pending}
                className="me-auto text-danger"
                onClick={() =>
                  confirmDelete
                    ? start(async () => {
                        const r = await deleteCommitteeTemplate(item.id);
                        if (r.ok) onClose();
                        else setError(r.error);
                      })
                    : setConfirmDelete(true)
                }
              >
                <Icon name="trash" size={18} />
                {confirmDelete ? "تأكيد الحذف" : "حذف"}
              </Button>
            )}
            <Button variant="ghost" onClick={onClose}>إلغاء</Button>
            <Button
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const r = await saveCommitteeTemplate({
                    id: item?.id,
                    committee,
                    stage,
                    title,
                    description: description || null,
                    output,
                    days_before: stage === "prep" ? dayCount : 0,
                    per_meeting: stage === "prep" ? perMeeting : true,
                    active,
                  });
                  if (r.ok) onClose();
                  else setError(r.error);
                })
              }
            >
              {pending ? "جارٍ الحفظ…" : "حفظ"}
            </Button>
          </>
        ) : (
          <Button variant="ghost" onClick={onClose}>إغلاق</Button>
        )
      }
    >
      <fieldset disabled={!canEdit} className="contents">
        <FormError error={error} />
        {confirmDelete && (
          <Caption>حذف القالب لا يحذف المهام التي تولدت منه في المشاريع، ويمنع توليدها للقاءات الجديدة. للإيقاف المؤقت اختر «موقوفة».</Caption>
        )}
        <Field label="المهمة">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={!item} maxLength={150} />
        </Field>
        <Field label="وصف (اختياري)">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        </Field>
        <Group label="المرحلة">
          <div className="flex flex-wrap gap-2">
            {COMMITTEE_STAGES.map((s) => (
              <Pill key={s.key} on={stage === s.key} onClick={() => setStage(s.key)}>
                {s.label} · {s.when}
              </Pill>
            ))}
          </div>
        </Group>
        {stage === "prep" && (
          <>
            <Group label="متى تتولد؟" hint="الإعداد الأصل أن ينتهي قبل بداية المشروع. وفي الأيام المتتالية (معسكر أو رحلة) يجهز إعداد كل اللقاءات قبل أولها.">
              <div className="flex flex-wrap gap-2">
                <Pill on={!perMeeting} onClick={() => { setPerMeeting(false); setDayCount(3); }}>مرة للمشروع</Pill>
                <Pill on={perMeeting} onClick={() => { setPerMeeting(true); setDayCount(1); }}>تتكرر لكل لقاء</Pill>
              </div>
            </Group>
            <Field label="موعد المهمة">
              <Select value={dayCount} onChange={(e) => setDayCount(Number(e.target.value))}>
                {Array.from({ length: 31 }, (_, n) => (
                  <option key={n} value={n}>{before(n, perMeeting)}</option>
                ))}
              </Select>
            </Field>
          </>
        )}
        <Group label="ما يُسلَّم عند الإنجاز">
          <div className="flex flex-wrap gap-2">
            {OUTPUT_KEYS.map((o) => (
              <Pill key={o} on={output === o} onClick={() => setOutput(o)}>
                {OUTPUT_LABEL[o]}
              </Pill>
            ))}
          </div>
        </Group>
        <Group label="الحالة" hint="المهمة الموقوفة لا تتولد للقاءات الجديدة.">
          <div className="flex flex-wrap gap-2">
            <Pill on={active} onClick={() => setActive(true)}>مفعّلة</Pill>
            <Pill on={!active} onClick={() => setActive(false)}>موقوفة</Pill>
          </div>
        </Group>
      </fieldset>
    </Modal>
  );
}
