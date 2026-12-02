import { AnanSymbol, type LogoTone } from "@/components/brand/AnanLogo";

/**
 * رمز عنان الصغير (للهيدر والترويسات). الشعار الكامل والمؤشر في components/brand/AnanLogo.
 * size = الارتفاع بالبكسل، والعرض يتبع نسبة الرمز.
 */
export function Mark({ size = 24, tone = "reverse" }: { size?: number; tone?: LogoTone }) {
  return <AnanSymbol height={size} tone={tone} />;
}
