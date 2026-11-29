"use client";

import { useLayoutEffect, useRef } from "react";

// أول تحميل للصفحة: الرقم ظهر كاملاً من الخادم، فلا نعيده للصفر إن تأخر التشغيل.
// يُحسم مرة لكل الأرقام في التحميل نفسه، ثم يعود للعدّ في التنقل داخل المنظومة.
let late: boolean | null = null;
function isLate() {
  if (late === null) {
    late = performance.now() > 600;
    setTimeout(() => (late = false), 0);
  }
  return late;
}

const grouped = new Intl.NumberFormat("ar-SA-u-nu-latn", { maximumFractionDigits: 0 });

/** رقم يعدّ من الصفر إلى قيمته مرة واحدة عند الظهور (دليل التصميم §6) */
export function CountUp({ value, ms = 700, group = false }: { value: number; ms?: number; /** فواصل الآلاف للمبالغ */ group?: boolean }) {
  const fmt = (n: number) => (group ? grouped.format(n) : String(n));
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || value <= 0 || isLate() || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      el.textContent = fmt(Math.round(value * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    el.textContent = "0";
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      el.textContent = fmt(value);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, ms, group]);
  return <span ref={ref}>{fmt(value)}</span>;
}
