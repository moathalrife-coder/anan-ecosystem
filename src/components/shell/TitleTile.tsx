import type { ReactNode } from "react";
import { SymbolArt } from "@/components/ui/SymbolArt";

/**
 * عنوان كل صفحة في بلاطة كريمية صغيرة تحت الهيدر («هوية عنان 2026»: الكريمي لسطح مميز صغير
 * فوق الأرضية الباردة). في الزاوية العين والموجة مكبّرة ومقصوصة عند الحافة، خفيفة ولا تمر على الكلام.
 */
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
    <section className="print-flat relative overflow-hidden bg-cream rounded-[24px] p-5 sm:px-8 sm:py-7 text-ink flex flex-wrap gap-4 items-end justify-between">
      {/* الرمز خفياً: العين والموجة مقصوصة عند الحافة، ونقطة عنان البرتقالية في مكانها */}
      <SymbolArt tone="navy" className="end-[-40px] bottom-[-26px] w-[120px] sm:end-[-30px] sm:bottom-[-34px] sm:w-[170px]" />
      <div className="relative flex flex-col gap-1.5 min-w-0 pe-6 sm:pe-0">
        {crumb && <span className="text-[13px] text-muted">{crumb}</span>}
        <h1 className="m-0 font-display text-[26px] leading-[40px] sm:text-[30px] sm:leading-[46px] font-bold text-primary">{title}</h1>
        {meta && <div className="flex flex-wrap gap-x-4 gap-y-2 text-[14px] text-muted">{meta}</div>}
      </div>
      {actions && <div className="relative no-print flex flex-wrap gap-2">{actions}</div>}
    </section>
  );
}
