import type React from "react";
import type { ReactNode } from "react";

/**
 * قسم من «قصة» الصفحة (دليل التصميم §3): عنوان خارج البطاقة وسطر يشرحه،
 * ثم المحتوى. الأقسام تُرتَّب من الأهم إلى التفاصيل، وبينها مسافة واسعة.
 */
export function Section({
  title,
  lead,
  action,
  children,
  id,
  order,
  num,
  className = "",
}: {
  title: ReactNode;
  lead?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  id?: string;
  /** ترتيب ظهوره في القصة (0، 1، 2…)؛ يفعّل حركة الظهور */
  order?: number;
  /** ترقيم القسم في القصة: مربع برتقالي صغير بجانب العنوان */
  num?: number;
  className?: string;
}) {
  return (
    <section
      id={id}
      className={`flex flex-col gap-3 min-w-0 scroll-mt-4 ${order !== undefined ? "motion-rise" : ""} ${className}`}
      style={order !== undefined ? ({ "--i": order } as React.CSSProperties) : undefined}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-1">
        <div className="flex items-start gap-3 min-w-0">
          {num !== undefined && (
            <span aria-hidden className="mt-1 w-8 h-8 rounded-[12px] bg-accent text-on-accent font-display font-bold text-[16px] inline-flex items-center justify-center flex-none">
              {num}
            </span>
          )}
          <div className="flex flex-col gap-0.5 min-w-0">
            <h2 className="m-0 font-display text-[22px] leading-[34px] sm:text-[26px] sm:leading-[38px] font-bold text-primary">{title}</h2>
            {lead && <p className="m-0 text-[15px] leading-6 sm:text-[16px] sm:leading-7 text-muted">{lead}</p>}
          </div>
        </div>
        {action && <div className="no-print">{action}</div>}
      </div>
      {children}
    </section>
  );
}

/** سطح أبيض هادئ لمحتوى القسم: بلا عنوان داخلي، وحشوة واحدة ثابتة */
export function Surface({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`print-flat bg-card rounded-[24px] shadow-[var(--shadow-card)] px-5 sm:px-6 py-2 min-w-0 ${className}`}>{children}</div>
  );
}

/** باقي القائمة مطويّ خلف سطر واحد، ويتفتح عند الضغط بلا جافاسكربت */
export function MoreList({ count, children }: { count: number; children: ReactNode }) {
  if (count <= 0) return null;
  return (
    <details className="group border-t border-line">
      <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer min-h-12 flex items-center gap-2 text-[14px] font-semibold text-blue">
        <span className="group-open:hidden">عرض {count === 1 ? "عنصر آخر" : count === 2 ? "عنصرين آخرين" : `${count} عناصر أخرى`}</span>
        <span className="hidden group-open:inline">إخفاء</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className="transition-transform group-open:rotate-180">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="motion-open">{children}</div>
    </details>
  );
}
