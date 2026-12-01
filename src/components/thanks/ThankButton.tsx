"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/Icon";
import { giveThanks } from "@/app/(app)/thanks-actions";

/** «شكراً» لصاحب الفكرة. صاحبها يرى العدد فقط */
export function ThankButton({ kind, id, count, thanked, own }: {
  kind: "library" | "rec"; id: string; count: number; thanked: boolean; own: boolean;
}) {
  const [n, setN] = useState(count);
  const [done, setDone] = useState(thanked);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const label = n === 0 ? "" : n === 1 ? "شكر واحد" : n === 2 ? "شكران" : n <= 10 ? `${n} شكر` : `${n} شكراً`;

  if (own || done) {
    return (
      <span className="inline-flex items-center gap-1.5 min-h-10 text-[14px] text-muted" role="status">
        <Icon name="star" size={18} className={n ? "text-orange" : "text-muted"} />
        {done && !own ? `شكرته${n > 1 ? ` · ${label}` : ""}` : n ? label : "لم يصلها شكر بعد"}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" disabled={pending}
        onClick={(e) => {
          e.stopPropagation();
          setError(null);
          start(async () => {
            const r = await giveThanks(kind, id);
            if (!r.ok) return setError(r.error);
            setN(r.count);
            setDone(true);
          });
        }}
        className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-[10px] border border-line bg-surface text-navy text-[14px] font-semibold hover:bg-blue-tint cursor-pointer disabled:opacity-60">
        <Icon name="star" size={18} className="text-orange" />
        شكراً
        {n > 0 && <span className="text-muted font-normal">· {n}</span>}
      </button>
      {error && <span className="text-[13px] text-danger" role="alert">{error}</span>}
    </span>
  );
}
