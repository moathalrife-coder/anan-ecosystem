import type { CSSProperties } from "react";
import { FULL, HORIZONTAL, SYMBOL } from "./paths";

/**
 * شعار عنان الرسمي (فاكتور SVG) من «هوية عنان 2026».
 * الألوان حسب الخلفية:
 *  color   = على الأبيض والأرضية الفاتحة (أزرق + برتقالي)
 *  reverse = على الكحلي (أبيض + برتقالي)
 *  white   = على الأزرق والبرتقالي والصور الداكنة
 *  navy    = على الكريمي والبرتقالي بلون واحد
 * الشعار لا يُعدَّل ولا يُمطّ: نحدد الارتفاع فقط ويتبعه العرض.
 * نسخ الملفات للتنزيل في public/brand/.
 */
export type LogoTone = "color" | "reverse" | "white" | "navy";

const TONES: Record<LogoTone, { wave: string; accent: string }> = {
  color: { wave: "#325FAF", accent: "#FE8700" },
  reverse: { wave: "#FFFFFF", accent: "#FE8700" },
  white: { wave: "#FFFFFF", accent: "#FFFFFF" },
  navy: { wave: "#1B2D52", accent: "#1B2D52" },
};

type Shape = { w: number; h: number; wave: string; accent: string; dot: readonly [number, number, number] };

function Drawing({
  shape,
  height,
  tone,
  bounce = false,
  label = "عنان",
  className,
}: {
  shape: Shape;
  height: number;
  tone: LogoTone;
  bounce?: boolean;
  label?: string | null;
  className?: string;
}) {
  const c = TONES[tone];
  const [cx, cy, r] = shape.dot;
  // مساحة فوق الشعار حتى لا تُقص النقطة وهي تقفز
  const top = bounce ? Math.round(r * 1.6) : 0;
  const vh = shape.h + top;
  return (
    <svg
      viewBox={`0 ${-top} ${shape.w} ${vh}`}
      height={height}
      width={(height * shape.w) / vh}
      className={className ?? "block"}
      style={{ flex: "none", overflow: "visible" }}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {shape.accent && <path fill={c.accent} d={shape.accent} />}
      <path fill={c.wave} d={shape.wave} />
      <circle
        className={bounce ? "anan-dot-bounce" : undefined}
        style={bounce ? ({ "--jump": `${-Math.round(r * 1.4)}px` } as CSSProperties) : undefined}
        fill={c.accent}
        cx={cx}
        cy={cy}
        r={r}
      />
    </svg>
  );
}

/** الرمز فقط: النقطة والعين مع الموجة */
export function AnanSymbol({
  height = 24,
  tone = "color",
  bounce,
  label,
  className,
}: {
  height?: number;
  tone?: LogoTone;
  bounce?: boolean;
  label?: string | null;
  className?: string;
}) {
  return <Drawing shape={SYMBOL} height={height} tone={tone} bounce={bounce} label={label} className={className} />;
}

/** الشعار الكامل: العمودي (الأساسي) أو الأفقي */
export function AnanLogo({
  layout = "full",
  height = 80,
  tone = "color",
  label,
  className,
}: {
  layout?: "full" | "horizontal";
  height?: number;
  tone?: LogoTone;
  label?: string | null;
  className?: string;
}) {
  return (
    <Drawing shape={layout === "full" ? FULL : HORIZONTAL} height={height} tone={tone} label={label} className={className} />
  );
}

/** مؤشر التحميل: الرمز والنقطة تقفز فوق العين */
export function AnanLoader({ text = "جارٍ التحميل…", size = 72 }: { text?: string | null; size?: number }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center gap-3">
      <AnanSymbol height={size} bounce label={null} className="block" />
      {text ? <span className="text-[14px] text-muted">{text}</span> : <span className="sr-only">جارٍ التحميل…</span>}
    </div>
  );
}
