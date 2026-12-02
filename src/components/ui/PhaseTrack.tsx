import type React from "react";
import { PHASE_NAMES } from "@/lib/roles";

/**
 * رحلة المشروع في سطر واحد بأسلوب الخط الزمني («هوية عنان 2026»، Timeline): خط والمراحل نقاط عليه.
 * المنجز نقطة كحلية، والمرحلة الحالية نقطة عنان البرتقالية، والخط بعدها يمتلئ بقدر جاهزيتها.
 */
export function PhaseTrack({ phase, readiness }: { phase: number; readiness: number | null }) {
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <div className="flex items-center h-4" dir="rtl" role="img" aria-label={`المرحلة ${phase} من ${PHASE_NAMES.length}: ${PHASE_NAMES[phase - 1]}${readiness !== null ? `، جاهزيتها ${readiness}٪` : ""}`}>
        {PHASE_NAMES.map((_, i) => {
          const n = i + 1;
          const fill = n < phase ? 100 : n === phase ? (readiness ?? 0) : 0;
          return (
            <span key={n} className={`flex items-center min-w-0 ${n < PHASE_NAMES.length ? "flex-1" : ""}`}>
              <PhaseDot state={n < phase ? "done" : n === phase ? "current" : "next"} />
              {n < PHASE_NAMES.length && (
                <span className="flex-1 h-[3px] mx-1 rounded-full bg-surface-2 overflow-hidden">
                  <span className="motion-fill block h-full rounded-full bg-primary-soft" style={{ width: `${fill}%`, "--i": i } as React.CSSProperties} />
                </span>
              )}
            </span>
          );
        })}
      </div>
      <span className="text-[13px] text-muted">
        <span className="font-bold text-navy">{PHASE_NAMES[phase - 1]}</span>
        {" · "}المرحلة {phase} من {PHASE_NAMES.length}
        {readiness !== null && <> · جاهزيتها {readiness}٪</>}
      </span>
    </div>
  );
}

/** نقطة مرحلة: المنجزة كحلية، والحالية نقطة عنان البرتقالية، والقادمة حلقة فارغة */
export function PhaseDot({ state, size = "sm" }: { state: "done" | "current" | "next"; size?: "sm" | "lg" }) {
  const big = size === "lg";
  if (state === "current")
    return <span className={`flex-none rounded-full bg-accent ring-4 ring-accent-tint ${big ? "w-5 h-5" : "w-3.5 h-3.5"}`} />;
  if (state === "done") return <span className={`flex-none rounded-full bg-primary ${big ? "w-3.5 h-3.5" : "w-2.5 h-2.5"}`} />;
  return <span className={`flex-none rounded-full bg-card border-2 border-line ${big ? "w-3.5 h-3.5" : "w-2.5 h-2.5"}`} />;
}
