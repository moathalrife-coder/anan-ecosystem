import type React from "react";
import { PHASE_NAMES } from "@/lib/roles";

/**
 * رحلة المشروع في سطر واحد: ست مراحل، المنجز ممتلئ، والحالية تمتلئ بقدر جاهزيتها.
 * تجيب على «وين وصلنا؟» بنظرة.
 */
export function PhaseTrack({ phase, readiness }: { phase: number; readiness: number | null }) {
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <div className="flex gap-1" role="img" aria-label={`المرحلة ${phase} من ${PHASE_NAMES.length}: ${PHASE_NAMES[phase - 1]}${readiness !== null ? `، جاهزيتها ${readiness}٪` : ""}`}>
        {PHASE_NAMES.map((_, i) => {
          const n = i + 1;
          const fill = n < phase ? 100 : n === phase ? (readiness ?? 0) : 0;
          return (
            <span key={n} className={`flex-1 h-2 rounded-full overflow-hidden ${n === phase ? "bg-orange/20" : "bg-[#e8eef8]"}`}>
              <span className={`motion-fill block h-full rounded-full ${n === phase ? "bg-orange" : "bg-blue"}`} style={{ width: `${fill}%`, "--i": i } as React.CSSProperties} />
            </span>
          );
        })}
      </div>
      <span className="text-[13px] text-muted">
        <span className="font-semibold text-navy">{PHASE_NAMES[phase - 1]}</span>
        {" · "}المرحلة {phase} من {PHASE_NAMES.length}
        {readiness !== null && <> · جاهزيتها {readiness}٪</>}
      </span>
    </div>
  );
}
