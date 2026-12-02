import type { Metadata } from "next";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { quizMark } from "@/lib/quiz";
import { Mark } from "@/components/ui/Mark";
import { QuizForm } from "@/components/quiz/QuizForm";

export const metadata: Metadata = { title: "أسئلة الجلسة" };

type Form = { project: string; title: string; phase: "pre" | "post"; open: boolean; questions: { q: string; choices: string[] }[] };

export default async function QuizPage({ params }: PageProps<"/q/[token]">) {
  const { token } = await params;
  const valid = /^[0-9a-f]{32}$/.test(token);
  const supabase = await createClient();
  const { data } = valid ? await supabase.rpc("quiz_form", { p_token: token }) : { data: null };
  const sent = valid && (await cookies()).has(quizMark(token));
  const form = data as Form | null;
  const box = "m-0 rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-6 text-center text-[15px]";
  return (
    <div className="min-h-dvh bg-page px-4 py-6 flex flex-col items-center gap-5">
      <header className="w-full max-w-[560px] rounded-[24px] bg-navy text-white p-5 flex items-center gap-3">
        <Mark size={40} />
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="font-display font-bold text-[20px]">{form ? form.title : "عنان"}</span>
          <span className="text-[14px] text-on-navy-strong">
            {form ? `${form.phase === "pre" ? "الأسئلة القبلية" : "الأسئلة البعدية"} · ${form.project}` : "أسئلة الجلسة"}
          </span>
        </div>
      </header>
      <main className="w-full max-w-[560px]">
        {!form ? (
          <p className={box}>الرابط غير صالح.</p>
        ) : !form.open && !sent ? (
          <p className={box}>{form.phase === "pre" ? "انتهى وقت الأسئلة القبلية." : "الأسئلة البعدية ليست مفتوحة الآن."} شكراً لاهتمامك.</p>
        ) : (
          // النموذج يبقى بعد الإرسال حتى تظهر للمشارك نتيجته (الصفحة تُحدَّث بعد حفظ علامة الجهاز)
          <QuizForm token={token} phase={form.phase} questions={form.questions} sent={sent} />
        )}
      </main>
      <span className="text-[13px] text-muted">عنان | ملتقى آمن للشباب</span>
    </div>
  );
}
