/* eslint-disable @next/next/no-img-element */
/**
 * روح عنان على الكتلة الداكنة («هوية عنان 2026» §2): العين والموجة بالرسم الخطي الأبيض،
 * مكبّرة ومقصوصة عند حافة نهاية السطر، ونقطة عنان البرتقالية في مكانها من الرمز.
 * الأب يحتاج `relative overflow-hidden`، والمحتوى فوقها `relative`. لا تمر على نص:
 * على الجوال تصغر وتنزل للزاوية.
 */
/** التوهّج على الكحلي العميق («هوية عنان 2026» §3): عمق glow-navy-deep من ركن، وبرتقالي دافئ 28٪ من الركن المقابل */
export const DARK_GLOW = {
  backgroundImage: "radial-gradient(70% 90% at 0% 100%, rgba(254,135,0,.28), transparent 60%), radial-gradient(90% 80% at 100% 0%, #2a4377, transparent 70%)",
} as const;

export function SymbolArt({ tone = "white", className }: { tone?: "white" | "navy"; className?: string }) {
  const navy = tone === "navy";
  return (
    <div aria-hidden className={`pointer-events-none select-none absolute ${className ?? "end-[-60px] bottom-[-22px] w-[190px] sm:end-[-50px] sm:bottom-[-24px] sm:w-[330px]"}`}>
      <div className="relative w-full aspect-[800/402]" dir="ltr">
        <img src={navy ? "/brand/anan-ain-wave-navy.png" : "/brand/anan-line-outline-white.png"} alt="" className={`absolute inset-0 w-full h-full ${navy ? "opacity-[.07]" : "opacity-[.22]"}`} />
        {/* النقطة: موضعها من الرمز الأصلي */}
        <span className={`absolute rounded-full bg-accent ${navy ? "opacity-90" : ""}`} style={{ left: "31.5%", top: "1%", width: "18.5%", aspectRatio: "1" }} />
      </div>
    </div>
  );
}
