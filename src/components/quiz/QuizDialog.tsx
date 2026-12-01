"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Caption } from "@/components/ui/Card";
import { FormError } from "@/components/settings/form";
import { LETTERS, QUIZ_PHASE_LABEL, type Quiz, type QuizPhase } from "@/lib/quiz";
import { setQuizPhase } from "@/app/(app)/projects/[id]/committees/[committee]/actions";

/** ملخص قصير تحت الجلسة في الخطة */
export function quizSummary(q: Quiz | undefined): { text: string; tone: "neutral" | "info" | "success" } {
  if (!q) return { text: "لم يُفتح رابط بعد", tone: "neutral" };
  if (q.pre.pct !== null && q.post.pct !== null) return { text: `قبل ${q.pre.pct}% · بعد ${q.post.pct}%`, tone: "success" };
  return { text: QUIZ_PHASE_LABEL[q.phase], tone: q.phase === "closed" ? "neutral" : "info" };
}

export function QuizDialog({ projectId, committee, itemId, title, quiz, canWrite, onClose }: {
  projectId: string; committee: string; itemId: string; title: string; quiz: Quiz | undefined; canWrite: boolean; onClose: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const go = (phase: QuizPhase) =>
    start(async () => {
      setError(null);
      const r = await setQuizPhase(projectId, committee, itemId, phase);
      if (!r.ok) return setError(r.error);
      router.refresh();
    });
  const link = (t: string) => `${typeof window === "undefined" ? "" : window.location.origin}/q/${t}`;
  const copy = async (t: string) => {
    try {
      await navigator.clipboard.writeText(link(t));
      setCopied(t);
    } catch {
      setCopied(null);
    }
  };
  const open = quiz && quiz.phase !== "closed" ? (quiz.phase === "pre" ? quiz.pre_token : quiz.post_token) : null;

  return (
    <Modal open onClose={onClose} icon="help" title={title} subtitle="الأسئلة القبلية والبعدية" size="lg"
      footer={<Button variant="ghost" onClick={onClose}>إغلاق</Button>}>
      <FormError error={error} />

      {canWrite && (
        <div className="flex flex-col gap-3">
          <Caption>
            افتح «رابط القبلية» وأرسله للمشاركين قبل الجلسة، ثم افتح «رابط البعدية» بعدها. الإجابات بلا أسماء.
            {quiz?.locked && " وصلت إجابات، فالأسئلة ثابتة الآن ولا يغيّرها تعديل الخطة."}
          </Caption>
          {open && (
            <div className="rounded-[12px] bg-page p-3 flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-semibold text-navy">{quiz!.phase === "pre" ? "رابط القبلية" : "رابط البعدية"}</span>
              <code dir="ltr" className="flex-1 min-w-[180px] text-[13px] truncate">{link(open)}</code>
              <Button variant="ghost" onClick={() => copy(open)}>
                <Icon name={copied === open ? "check" : "link"} size={16} />
                {copied === open ? "نُسخ" : "نسخ الرابط"}
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {(!quiz || quiz.phase === "closed") && (
              <Button disabled={pending} onClick={() => go("pre")}>
                <Icon name="send" size={16} />
                {quiz ? "إعادة فتح القبلية" : "فتح رابط القبلية"}
              </Button>
            )}
            {quiz && quiz.phase !== "post" && (
              <Button variant={quiz.phase === "pre" ? "primary" : "ghost"} disabled={pending} onClick={() => go("post")}>
                <Icon name="send" size={16} />
                {quiz.phase === "pre" ? "فتح رابط البعدية (تُغلق القبلية)" : "إعادة فتح البعدية"}
              </Button>
            )}
            {quiz && quiz.phase !== "closed" && (
              <Button variant="ghost" disabled={pending} onClick={() => go("closed")}>
                <Icon name="block" size={16} />
                إغلاق الروابط
              </Button>
            )}
          </div>
        </div>
      )}

      {!quiz ? (
        <Caption>لم يُفتح رابط لهذه الجلسة بعد.</Caption>
      ) : (
        <div className="flex flex-col gap-4 border-t border-line pt-4">
          <div className="grid grid-cols-2 gap-3">
            {(["pre", "post"] as const).map((ph) => (
              <div key={ph} className={`rounded-[16px] p-4 flex flex-col gap-1 ${ph === "post" ? "bg-accent-tint" : "bg-page"}`}>
                <span className="text-[13px] text-muted">{ph === "pre" ? "قبل الجلسة" : "بعد الجلسة"}</span>
                <b className="font-display text-[30px] leading-[40px] text-navy">{quiz[ph].pct === null ? "—" : `${quiz[ph].pct}%`}</b>
                <span className="text-[13px] text-muted">
                  {quiz[ph].n === 0 ? "لا إجابات" : `${quiz[ph].n} ${quiz[ph].n === 1 ? "مشارك" : quiz[ph].n === 2 ? "مشاركان" : quiz[ph].n <= 10 ? "مشاركين" : "مشاركاً"}`}
                </span>
              </div>
            ))}
          </div>
          <Caption>النسبة = الإجابات الصحيحة من كل الإجابات.</Caption>
          <ol className="m-0 p-0 list-none flex flex-col">
            {quiz.questions.map((q, i) => (
              <li key={i} className="py-3 border-t border-line first:border-t-0 flex flex-col gap-2">
                <span className="text-[15px] font-semibold">{i + 1}. {q.q}</span>
                <span className="text-[13px] text-muted">الصحيحة: {LETTERS[q.correct]}) {q.choices[q.correct]}</span>
                {(["pre", "post"] as const).map((ph) => (
                  <div key={ph} className="flex items-center gap-2 text-[13px]">
                    <span className="w-10 text-muted">{ph === "pre" ? "قبل" : "بعد"}</span>
                    <span className="flex-1 h-2.5 rounded-full bg-page overflow-hidden" aria-hidden>
                      <span className={`block h-full rounded-full ${ph === "post" ? "bg-accent" : "bg-blue"}`} style={{ width: `${q[ph] ?? 0}%` }} />
                    </span>
                    <b className="w-10 text-end">{q[ph] === null ? "—" : `${q[ph]}%`}</b>
                  </div>
                ))}
              </li>
            ))}
          </ol>
          <Badge tone={quiz.phase === "closed" ? "neutral" : "info"}>{QUIZ_PHASE_LABEL[quiz.phase]}</Badge>
        </div>
      )}
    </Modal>
  );
}
