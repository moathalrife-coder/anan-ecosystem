"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Modal } from "@/components/ui/Modal";
import { Field, FormError, Textarea } from "@/components/settings/form";
import { SG_KIND, SG_TOPIC, type SgKind, type SgTopic } from "@/lib/suggestions";
import { submitSuggestion } from "@/app/(app)/suggestions/actions";

/** زر «اقترح» في الشريط العلوي: يرسل أي مستخدم اقتراحاً أو سؤالاً أو شكوى */
export function SuggestButton({ inPage }: { inPage?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {inPage ? (
        <Button onClick={() => setOpen(true)}>
          <Icon name="idea" size={18} />
          اقترح
        </Button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} aria-label="اقترح"
          className="inline-flex items-center justify-center gap-2 min-h-10 min-w-10 lg:px-3 rounded-[12px] text-white font-semibold text-[14px] hover:bg-white/10 cursor-pointer">
          <Icon name="idea" size={22} />
          <span className="hidden lg:inline">اقترح</span>
        </button>
      )}
      {open && <SuggestDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function SuggestDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [kind, setKind] = useState<SgKind>("suggestion");
  const [topic, setTopic] = useState<SgTopic>("site");
  const [body, setBody] = useState("");
  const [anon, setAnon] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const send = () => start(async () => {
    setError(null);
    const r = await submitSuggestion(kind, topic, body, anon);
    if (!r.ok) return setError(r.error);
    setSent(true);
    router.refresh();
  });

  if (sent) {
    return (
      <Modal open onClose={onClose} title="وصلنا، شكراً لك" icon="idea"
        footer={<Button onClick={onClose}>إغلاق</Button>}>
        <div className="flex flex-col gap-3 text-[15px] leading-7">
          <p className="m-0">يقرؤه مدير المشاريع والإدارة العليا، ويصلك إشعار إذا ردّوا أو تغيّرت حالته.</p>
          <Link href="/suggestions" onClick={onClose} className="font-semibold">تابع ما أرسلته</Link>
        </div>
      </Modal>
    );
  }
  return (
    <Modal open onClose={onClose} title="اقترح" subtitle="فكرة، أو سؤال، أو ملاحظة: كلها تساعدنا نطوّر" icon="idea"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pending}>إلغاء</Button>
          <Button onClick={send} disabled={pending || body.trim().length < 5}>
            <Icon name="send" size={18} />
            إرسال
          </Button>
        </>
      }>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-semibold">النوع</span>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(SG_KIND) as SgKind[]).map((k) => <Pill key={k} on={kind === k} onClick={() => setKind(k)}>{SG_KIND[k].label}</Pill>)}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-semibold">عن</span>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(SG_TOPIC) as SgTopic[]).map((t) => <Pill key={t} on={topic === t} onClick={() => setTopic(t)}>{SG_TOPIC[t]}</Pill>)}
          </div>
        </div>
        <Field label="اكتب هنا">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={5}
            placeholder={kind === "question" ? "مثال: كيف أضيف مشرفاً لمشروعي؟" : kind === "complaint" ? "ما الذي حدث؟ ومتى؟" : "مثال: لو يصل تذكير قبل اللقاء بيوم"} />
        </Field>
        <label className="flex items-start gap-2.5 min-h-10 cursor-pointer text-[14px]">
          <input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} className="w-5 h-5 mt-0.5 accent-[var(--color-blue)]" />
          <span className="flex flex-col">
            <b>أرسل بدون اسمي</b>
            <span className="text-muted text-[13px]">لا يظهر اسمك لأحد في الموقع، وتقدر تتابع الرد من «اقتراحاتي».</span>
          </span>
        </label>
        <FormError error={error} />
      </div>
    </Modal>
  );
}
