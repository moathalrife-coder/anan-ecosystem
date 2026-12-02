"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Field, FormError, Textarea } from "@/components/settings/form";
import { sendFeedback } from "@/app/f/actions";
import type { Who } from "@/lib/closing";

const FACES = ["ضعيف", "مقبول", "جيد", "جيد جداً", "ممتاز"];

const KEY = "anan_feedback_";

export function FeedbackForm({ token, who, girls, questions }: { token: string; who: Who; girls: boolean; questions: string[] }) {
  const [scores, setScores] = useState<(number | null)[]>(questions.map(() => null));
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // من أرسل من هذا الجهاز يرى رسالة الشكر بدل تكرار التقييم
  const sent = useSyncExternalStore(() => () => {}, () => {
    try { return window.localStorage.getItem(KEY + token) === "1"; } catch { return false; }
  }, () => false);
  const [pending, start] = useTransition();
  const ready = scores.every((s) => s !== null);

  if (done || sent) {
    return (
      <div className="rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-6 flex flex-col items-center gap-3 text-center">
        <span className="w-12 h-12 rounded-full bg-success-bg text-success inline-flex items-center justify-center">
          <Icon name="success" size={26} />
        </span>
        <b className="font-display text-[20px] text-navy">وصل تقييمك</b>
        <p className="m-0 text-[15px] text-muted">شكراً لك. رأيك يساعدنا نحسّن البرامج القادمة.</p>
      </div>
    );
  }

  return (
    <form
      className="rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-5 flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        start(async () => {
          setError(null);
          const r = await sendFeedback(token, scores as number[], comment);
          if (r.ok) {
            try { window.localStorage.setItem(KEY + token, "1"); } catch {}
            setDone(true);
          }
          else setError(r.error);
        });
      }}
    >
      <p className="m-0 text-[15px] leading-7">
        {who === "guardian" ? "نسعد برأيكم في البرنامج." : "نسعد برأيك في البرنامج."} التقييم لا يتجاوز دقيقة، ولا يُطلب فيه اسم.
      </p>
      {questions.map((q, i) => (
        <div key={q} role="radiogroup" aria-label={q} className="flex flex-col gap-2">
          <span className="text-[15px] font-semibold">{q}</span>
          <div className="grid grid-cols-5 gap-1.5">
            {FACES.map((f, j) => {
              const on = scores[i] === j + 1;
              return (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setScores((s) => s.map((x, k) => (k === i ? j + 1 : x)))}
                  className={`min-h-14 rounded-[12px] border flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                    on ? "bg-blue-tint border-blue text-navy" : "bg-surface border-line-strong text-navy"
                  }`}
                >
                  <b className="font-display text-[18px] leading-6">{j + 1}</b>
                  <span className="text-[11px] text-muted">{f}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <Field label="ملاحظة (اختياري)">
        <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={500} placeholder={who === "guardian" ? `ما لاحظتموه على ${girls ? "ابنتكم" : "ابنكم"}، أو ما تقترحون تحسينه` : "ما أعجبك، أو ما تقترح تحسينه"} />
      </Field>
      <FormError error={error} />
      <Button type="submit" size="lg" disabled={!ready || pending}>
        <Icon name="send" size={18} />
        {pending ? "جارٍ الإرسال…" : "إرسال التقييم"}
      </Button>
    </form>
  );
}
