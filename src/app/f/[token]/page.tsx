import type { Metadata } from "next";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { sentCookie } from "@/lib/feedbackMark";
import { Mark } from "@/components/ui/Mark";
import { FeedbackForm } from "@/components/closing/FeedbackForm";
import type { Who } from "@/lib/closing";

export const metadata: Metadata = { title: "تقييم البرنامج" };

export default async function FeedbackPage({ params }: PageProps<"/f/[token]">) {
  const { token } = await params;
  const valid = /^[0-9a-f]{32}$/.test(token);
  const supabase = await createClient();
  const { data } = valid ? await supabase.rpc("feedback_form", { p_token: token }) : { data: null };
  const sent = valid && (await cookies()).has(sentCookie(token));
  const form = data as { project: string; who: Who; section: "boys" | "girls"; open: boolean; questions: string[] } | null;
  return (
    <div className="min-h-dvh bg-page px-4 py-6 flex flex-col items-center gap-5">
      <header className="w-full max-w-[560px] rounded-[20px] bg-navy text-white p-5 flex items-center gap-3">
        <Mark size={40} />
        <div className="flex flex-col gap-0.5">
          <span className="font-display font-bold text-[20px]">{form ? form.project : "عنان"}</span>
          <span className="text-[14px] text-on-navy-strong">{form?.who === "guardian" ? "تقييم أولياء الأمور" : form ? "تقييم المشاركين" : "تقييم البرنامج"}</span>
        </div>
      </header>
      <main className="w-full max-w-[560px]">
        {!form ? (
          <p className="m-0 rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-6 text-center text-[15px]">الرابط غير صالح.</p>
        ) : sent ? (
          <p className="m-0 rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-6 text-center text-[15px]">
            وصل تقييمك من هذا الجهاز. شكراً لك، رأيك يساعدنا نحسّن البرامج القادمة.
          </p>
        ) : !form.open ? (
          <p className="m-0 rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-6 text-center text-[15px]">
            انتهى وقت التقييم. شكراً لاهتمامك.
          </p>
        ) : (
          <FeedbackForm token={token} who={form.who} girls={form.section === "girls"} questions={form.questions} />
        )}
      </main>
      <span className="text-[13px] text-muted">عنان | ملتقى آمن للشباب</span>
    </div>
  );
}
