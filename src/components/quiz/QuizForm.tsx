"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { FormError } from "@/components/settings/form";
import { LETTERS } from "@/lib/quiz";
import { sendQuiz } from "@/app/q/actions";

export function QuizForm({ token, phase, questions, sent }: {
  token: string; phase: "pre" | "post"; questions: { q: string; choices: string[] }[];
  /** أُرسلت إجابات من هذا الجهاز من قبل */
  sent: boolean;
}) {
  const [picks, setPicks] = useState<(number | null)[]>(questions.map(() => null));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ correct?: number; total?: number } | null>(null);
  const [pending, start] = useTransition();
  const ready = picks.every((p) => p !== null);
  const left = picks.filter((p) => p === null).length;

  if (sent && !done) {
    return <p className="m-0 rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-6 text-center text-[15px]">وصلت إجاباتك من هذا الجهاز. شكراً لك.</p>;
  }

  if (done) {
    return (
      <div className="rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-6 flex flex-col items-center gap-3 text-center">
        <span className="w-12 h-12 rounded-full bg-success-bg text-success inline-flex items-center justify-center">
          <Icon name="success" size={26} />
        </span>
        <b className="font-display text-[20px] text-navy">وصلت إجاباتك</b>
        {done.total ? (
          <p className="m-0 text-[15px]">
            أجبت إجابة صحيحة عن <b className="font-display text-[18px] text-navy">{done.correct}</b> من {done.total}. شكراً لك.
          </p>
        ) : (
          <p className="m-0 text-[15px] text-muted">شكراً لك. نلتقي في الجلسة، وبعدها نعيد الأسئلة نفسها.</p>
        )}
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
          const r = await sendQuiz(token, picks as number[]);
          if (r.ok) setDone({ correct: r.correct, total: r.total });
          else setError(r.error);
        });
      }}
    >
      <p className="m-0 text-[15px] leading-7">
        {phase === "pre"
          ? "قبل الجلسة: أجب بما تعرفه الآن، ولا بأس إن لم تعرف. لا يُطلب اسمك."
          : "بعد الجلسة: نفس الأسئلة مرة ثانية لنعرف ما استفدته. لا يُطلب اسمك."}
      </p>
      {questions.map((q, i) => (
        <fieldset key={i} className="m-0 p-0 border-0 flex flex-col gap-2">
          <legend className="p-0 mb-2 text-[15px] font-semibold flex gap-2">
            <span aria-hidden className="w-7 h-7 rounded-[12px] bg-accent text-on-accent font-display font-bold text-[14px] inline-flex items-center justify-center flex-none">
              {i + 1}
            </span>
            <span className="pt-0.5">{q.q}</span>
          </legend>
          <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={q.q}>
            {q.choices.map((c, j) => {
              const on = picks[i] === j;
              return (
                <button key={j} type="button" role="radio" aria-checked={on}
                  onClick={() => setPicks((p) => p.map((x, k) => (k === i ? j : x)))}
                  className={`min-h-12 px-3 rounded-[12px] border text-start flex items-center gap-2.5 cursor-pointer text-[15px] ${
                    on ? "bg-blue-tint border-blue text-navy font-semibold" : "bg-surface border-line-strong text-ink"
                  }`}>
                  <span className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-[13px] font-bold flex-none ${on ? "bg-blue text-white" : "bg-page text-navy"}`}>
                    {LETTERS[j]}
                  </span>
                  {c}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <FormError error={error} />
      <Button type="submit" size="lg" disabled={!ready || pending}>
        <Icon name="send" size={18} />
        {pending ? "جارٍ الإرسال…" : ready ? "إرسال الإجابات" : `باقي ${left === 1 ? "سؤال واحد" : left === 2 ? "سؤالان" : `${left} أسئلة`}`}
      </Button>
    </form>
  );
}
