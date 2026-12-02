import Link from "next/link";
import type React from "react";
import type { ReactNode } from "react";
import { Icon } from "./Icon";
import type { IconName } from "@/lib/roles";

type Tone = "accent" | "calm" | "success";
const SIDE: Record<Tone, string> = {
  accent: "bg-accent text-on-accent", // يحتاج انتباهك الآن
  calm: "bg-surface-2 text-primary",
  success: "bg-success-bg text-success",
};

/**
 * أهم عنصر في الشاشة (دليل التصميم §2.1): بطاقة من جزأين، كتلة ملونة للحالة
 * وجزء أبيض للتفاصيل والزر. البرتقالي فقط لما يحتاج انتباهك الآن.
 */
export function FeatureCard({
  href,
  onClick,
  icon,
  state,
  tone = "accent",
  kicker,
  title,
  meta,
  action,
  quiet = false,
  className = "",
  style,
}: {
  href?: string;
  onClick?: () => void;
  icon: IconName;
  state: ReactNode;
  tone?: Tone;
  kicker?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  /** الزر بإطار بدل الممتلئ (حين لا يكون هذا الإجراء الأساسي في الشاشة) */
  quiet?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const cls = `group motion-lift no-underline text-start text-ink hover:text-ink bg-card rounded-[24px] rounded-ss-[8px] shadow-[var(--shadow-card)] flex items-stretch gap-2 p-2 w-full ${
    href || onClick ? "cursor-pointer" : ""
  } ${className}`;
  const inner = (
    <>
      <span className={`w-[96px] sm:w-[140px] flex-none rounded-[16px] rounded-ss-[4px] flex flex-col items-center justify-center gap-2 p-3 text-center ${SIDE[tone]}`}>
        <Icon name={icon} size={28} />
        <span className="text-[13px] leading-5 sm:text-[14px] font-bold">{state}</span>
      </span>
      <span className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 p-3 sm:p-4">
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          {kicker && <span className="text-[13px] font-bold text-muted">{kicker}</span>}
          <span className="font-display font-bold text-[19px] leading-[30px] sm:text-[22px] sm:leading-[34px] text-primary">{title}</span>
          {meta && <span className="text-[14px] leading-[22px] text-muted">{meta}</span>}
        </span>
        {action && (
          <span
            className={`self-start sm:self-center inline-flex items-center gap-2 rounded-full font-semibold text-[15px] min-h-11 px-6 transition-colors ${
              quiet ? "border border-line-strong text-primary group-hover:bg-soft" : "bg-primary text-on-primary group-hover:bg-primary-soft"
            }`}
          >
            {action}
            <Icon name="forward" size={18} />
          </span>
        )}
      </span>
    </>
  );
  if (href) return <Link href={href} className={cls} style={style}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cls} style={style}>{inner}</button>;
  return <div className={cls.replace("motion-lift", "")} style={style}>{inner}</div>;
}
