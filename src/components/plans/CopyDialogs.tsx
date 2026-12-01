"use client";

import { arCount } from "@/lib/marketing";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Caption } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/settings/form";
import type { PartDef, PlanItem } from "@/lib/plans";
import { pastPlanItems, type PastProject } from "@/app/(app)/projects/[id]/committees/[committee]/actions";

type MeetingOpt = { id: string; label: string };

/** نسخ عناصر من مشروع سابق: تُنسخ كمسودة قابلة للتعديل */
export function CopyPastDialog({ projectId, committee, part, meetings, pending, onClose, onCopy }: {
  projectId: string; committee: string; part: PartDef; meetings: MeetingOpt[]; pending: boolean;
  onClose: () => void; onCopy: (items: string[], meeting: string | null) => void;
}) {
  const [list, setList] = useState<PastProject[] | null>(null);
  const [q, setQ] = useState("");
  const [proj, setProj] = useState<string | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [meeting, setMeeting] = useState("");

  useEffect(() => {
    let live = true;
    pastPlanItems(projectId, committee, part.key).then((r) => { if (live) setList(r); });
    return () => { live = false; };
  }, [projectId, committee, part.key]);

  const shown = (list ?? []).filter((p) => !q.trim() || p.name.includes(q.trim()) || (p.season ?? "").includes(q.trim()));
  const picked = list?.find((p) => p.id === proj);

  return (
    <Modal open onClose={onClose} title="نسخ من مشروع سابق" subtitle={part.label} icon="copy" size="lg"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={sel.length === 0 || pending} onClick={() => onCopy(sel, meeting || null)}>
            <Icon name="copy" size={16} />
            نسخ {sel.length ? `(${sel.length})` : ""}
          </Button>
        </div>
      }>
      <div className="flex flex-col gap-4">
        <Field label="ابحث في المشاريع السابقة">
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="اسم المشروع أو الموسم" />
        </Field>
        {list === null ? (
          <Caption>جارٍ التحميل…</Caption>
        ) : shown.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-line-strong p-4 text-center text-[14px] text-muted">
            لا مشاريع سابقة فيها «{part.label}» تستطيع رؤيتها.
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {shown.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => { setProj(p.id); setSel(p.items.map((i) => i.id)); }} aria-pressed={proj === p.id}
                  className={`w-full text-start rounded-[12px] border p-3 flex items-center gap-3 cursor-pointer ${proj === p.id ? "border-blue bg-blue-tint" : "border-line bg-surface hover:bg-page"}`}>
                  <span className="w-10 h-10 rounded-[12px] bg-page inline-flex items-center justify-center flex-none"><Icon name="archive" size={20} /></span>
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="font-semibold text-[15px]">{p.name}</span>
                    <span className="text-[13px] text-muted">{p.season ? `الموسم ${p.season} · ` : ""}{arCount(p.items.length, ["عنصر واحد", "عنصران", "عناصر", "عنصراً"])}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {picked && (
          <>
            <Field label={`${part.label} المراد نسخها`}>
              <div className="flex flex-wrap gap-2">
                {picked.items.map((i) => (
                  <Pill key={i.id} on={sel.includes(i.id)} onClick={() => setSel((s) => (s.includes(i.id) ? s.filter((x) => x !== i.id) : [...s, i.id]))}>
                    {i.title}
                  </Pill>
                ))}
              </div>
            </Field>
            {part.meeting && meetings.length > 0 && (
              <Field label="تُربط باللقاء" hint="تقدر تغيّر لقاء كل عنصر بعد النسخ.">
                <Select value={meeting} onChange={(e) => setMeeting(e.target.value)}>
                  <option value="">بدون لقاء</option>
                  {meetings.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </Select>
              </Field>
            )}
            <Caption>تُنسخ كمسودة تقدر تعدّلها.</Caption>
          </>
        )}
      </div>
    </Modal>
  );
}

/** نسخ عناصر لقاء إلى لقاء آخر في نفس المشروع */
export function CopyMeetingDialog({ part, items, meetings, pending, initialFrom, onClose, onCopy }: {
  part: PartDef; items: PlanItem[]; meetings: MeetingOpt[]; pending: boolean; initialFrom: string | null;
  onClose: () => void; onCopy: (items: string[], to: string[]) => void;
}) {
  const withItems = meetings.filter((m) => items.some((i) => i.meeting_id === m.id));
  const [from, setFrom] = useState(initialFrom && withItems.some((m) => m.id === initialFrom) ? initialFrom : withItems[0]?.id ?? "");
  const [to, setTo] = useState<string[]>([]);
  const src = items.filter((i) => i.meeting_id === from);
  return (
    <Modal open onClose={onClose} title="نسخ إلى لقاءات أخرى" subtitle={part.label} icon="copy"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={!from || to.length === 0 || src.length === 0 || pending}
            onClick={() => onCopy(src.map((i) => i.id), to)}>
            <Icon name="copy" size={16} />
            نسخ
          </Button>
        </div>
      }>
      <div className="flex flex-col gap-4">
        {withItems.length === 0 ? (
          <Caption>لا عناصر مرتبطة بلقاء بعد.</Caption>
        ) : (
          <>
            <Field label="من اللقاء" hint={`${src.length} ${part.itemLabel}: ${src.map((i) => i.title).join("، ")}`}>
              <Select value={from} onChange={(e) => { setFrom(e.target.value); setTo([]); }}>
                {withItems.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </Select>
            </Field>
            <Field label="إلى">
              <div className="flex flex-wrap gap-2">
                {meetings.filter((m) => m.id !== from).map((m) => (
                  <Pill key={m.id} on={to.includes(m.id)} onClick={() => setTo((s) => (s.includes(m.id) ? s.filter((x) => x !== m.id) : [...s, m.id]))}>
                    {m.label}
                  </Pill>
                ))}
              </div>
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}
