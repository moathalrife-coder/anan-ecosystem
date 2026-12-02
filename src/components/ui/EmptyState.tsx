/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from "react";

/**
 * الحالة الفارغة («هوية عنان 2026»، EmptyStates): رمز عنان، وجملة بصوت عنان، وخطوة تالية.
 * لا تُترك مساحة بيضاء ولا رسالة تقنية جافة.
 */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 py-2">
      <img src="/brand/anan-symbol-color.svg" alt="" width={64} height={32} className="flex-none" />
      <div className="flex-1 min-w-[200px] flex flex-col gap-0.5">
        <span className="text-[16px] leading-7 font-bold text-ink">{title}</span>
        {children && <span className="text-[14px] leading-6 text-muted">{children}</span>}
      </div>
      {action}
    </div>
  );
}
