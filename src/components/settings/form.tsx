"use client";

import type { ComponentProps, ReactNode } from "react";

export const inputCls =
  "w-full box-border min-h-11 px-3 rounded-[12px] border border-line-strong bg-card font-[inherit] text-[15px] text-ink";

/** علامة الحقل الأساسي: مربع برتقالي صريح صغير، على فكرة مربع ترقيم الأقسام */
export function CoreMark() {
  return <span className="inline-block w-2.5 h-2.5 rounded-[3px] bg-accent flex-none" aria-hidden />;
}

/** علامة الحقل الاختياري: نقطة كحلية صغيرة */
export function OptMark() {
  return <span className="inline-block w-2 h-2 rounded-full bg-navy flex-none" aria-hidden />;
}

export function Field({ label, hint, core, optional, children }: {
  label: string; hint?: ReactNode; core?: boolean; optional?: boolean; children: ReactNode;
}) {
  return (
    <label className={`flex flex-col gap-1.5 text-[14px] font-semibold text-navy min-w-0`}>
      {core ? <span className="inline-flex items-center gap-2"><CoreMark />{label}<span className="sr-only"> (أساسي)</span></span>
        : optional ? <span className="inline-flex items-center gap-2"><OptMark />{label}<span className="sr-only"> (اختياري)</span></span>
        : label}
      {children}
      {hint && <span className="text-[13px] font-normal text-muted">{hint}</span>}
    </label>
  );
}

export function Group({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5 min-w-0">
      <span className="text-[14px] font-semibold text-navy">{label}</span>
      {children}
      {hint && <span className="text-[13px] text-muted">{hint}</span>}
    </div>
  );
}

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={`${inputCls} ${props.className ?? ""}`} />;
}

export function Select(props: ComponentProps<"select">) {
  return <select {...props} className={`${inputCls} px-2 ${props.className ?? ""}`} />;
}

export function Textarea(props: ComponentProps<"textarea">) {
  return <textarea {...props} className={`${inputCls} min-h-[76px] py-2.5 leading-6 resize-y ${props.className ?? ""}`} />;
}

export function FormError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-[12px] bg-danger-bg text-danger px-3.5 py-3 text-[14px] leading-[22px]">
      {error}
    </div>
  );
}
