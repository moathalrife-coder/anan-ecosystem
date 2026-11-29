import type { ReactNode } from "react";

/** عمود المحتوى الرئيسي بجانب الأشرطة. الصفحات القصصية تمرر gap-8 (دليل التصميم §3). */
export function PageBody({ children, gap = "gap-4" }: { children: ReactNode; gap?: "gap-4" | "gap-8" }) {
  return <main className={`flex-1 min-w-0 flex flex-col ${gap}`}>{children}</main>;
}
