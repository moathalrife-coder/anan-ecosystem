import type { ReactNode } from "react";

/** عنوان كل صفحة في بلاطة داكنة مستقلة تحت الهيدر */
export function TitleTile({
  crumb,
  title,
  meta,
  actions,
}: {
  crumb?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="print-flat relative overflow-hidden bg-primary rounded-[28px] sm:rounded-[36px] p-5 sm:px-8 sm:py-7 text-on-primary flex flex-wrap gap-4 items-end justify-between shadow-[var(--shadow-card)]">
      {/* لمسة «ذوق معاذ»: ربع دائرة برتقالية صغيرة في الزاوية، بعيدة عن الكلام والأزرار */}
      <span aria-hidden className="pointer-events-none absolute -top-8 -end-8 w-16 h-16 rounded-full bg-accent" />
      <div className="relative flex flex-col gap-1.5 min-w-0 pe-6 sm:pe-0">
        {crumb && <span className="text-[13px] text-on-navy">{crumb}</span>}
        <h1 className="m-0 font-display text-[26px] leading-[38px] sm:text-[32px] sm:leading-[46px] font-bold">{title}</h1>
        {meta && <div className="flex flex-wrap gap-x-4 gap-y-2 text-[14px] text-on-navy-strong">{meta}</div>}
      </div>
      {actions && <div className="relative no-print flex flex-wrap gap-2">{actions}</div>}
    </section>
  );
}
