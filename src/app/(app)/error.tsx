"use client";

import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

/** خطأ غير متوقع داخل الموقع: رسالة واضحة مع «حاول مرة أخرى» بدل الشاشة التقنية */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="flex-1 min-w-0 flex justify-center py-10">
      <div className="bg-surface rounded-[16px] shadow-[var(--shadow-card)] p-6 max-w-[480px] w-full flex flex-col gap-3 text-center items-center">
        <span aria-hidden className="w-12 h-12 rounded-[12px] bg-warning-bg text-warning inline-flex items-center justify-center">
          <Icon name="warning" size={26} />
        </span>
        <h1 className="m-0 font-display text-[22px]">تعذّر عرض هذه الصفحة</h1>
        <p className="m-0 text-[14px] leading-[22px] text-muted">
          حدث خطأ غير متوقع، ولم يضِع شيء مما حفظته. جرّب مرة أخرى، وإن تكرر فأخبر مدير المشاريع.
        </p>
        <div className="flex flex-wrap gap-2 justify-center">
          <Button onClick={reset}>حاول مرة أخرى</Button>
          <ButtonLink href="/" variant="ghost">العودة إلى لوحتي</ButtonLink>
        </div>
        {error.digest && <p className="m-0 text-[12px] text-muted" dir="ltr">رمز الخطأ: {error.digest}</p>}
      </div>
    </main>
  );
}
