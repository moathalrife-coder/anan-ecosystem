/**
 * زخارف «ذوق معاذ» على الكتل الغامقة: كتلة برتقالية تخرج من الزاوية، ودوائر
 * متداخلة، وخط منحني، وشبكة نقاط. كلها في جهة نهاية السطر (اليسار) ولا تمر على نص.
 * الأب يحتاج `relative overflow-hidden`، والمحتوى فوقها `relative`.
 * لحصرها فوق صف الأرقام مرّر ارتفاع الجزء العلوي في المتغير --orn-h على الأب.
 */
export function Ornaments({ compact = false }: { compact?: boolean }) {
  return (
    <div aria-hidden className={`pointer-events-none absolute top-0 end-0 w-[46%] max-w-[460px] select-none ${compact ? "h-full" : "h-full sm:h-[var(--orn-h,100%)]"}`}>
      {/* الكتلة البرتقالية من الزاوية العليا */}
      <span className={`absolute rounded-full bg-accent ${compact ? "-top-16 -end-16 w-36 h-36" : "-top-14 -end-14 w-32 h-32 sm:-top-24 sm:-end-24 sm:w-64 sm:h-64"}`} />
      {/* دوائر متداخلة خفيفة */}
      <span className={`absolute rounded-full border border-white/15 ${compact ? "hidden" : "hidden sm:block top-10 end-36 w-56 h-56"}`} />
      <span className={`absolute rounded-full bg-primary-soft/70 ${compact ? "hidden" : "hidden sm:block top-24 end-12 w-40 h-40"}`} />
      {/* خط منحني */}
      <svg className={`absolute bottom-2 end-0 ${compact ? "hidden" : "hidden sm:block"}`} width="420" height="200" viewBox="0 0 420 200" fill="none">
        <path d="M0 190 C 120 170, 200 90, 420 60" stroke="white" strokeOpacity=".18" strokeWidth="2" />
      </svg>
      {/* شبكة نقاط */}
      <span
        className={`absolute ${compact ? "hidden" : "hidden sm:block bottom-6 end-[58%] w-24 h-16"}`}
        style={{ backgroundImage: "radial-gradient(circle, rgba(255,255,255,.32) 1.5px, transparent 1.6px)", backgroundSize: "14px 14px" }}
      />
    </div>
  );
}
