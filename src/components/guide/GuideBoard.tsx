"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Input } from "@/components/settings/form";
import { normalizeAr, splitWhy, type GuidePart, type GuideSection } from "@/lib/guide";
import { Md } from "./Md";

const matches = (p: GuidePart, q: string) => normalizeAr(`${p.title}\n${p.body}`).includes(q);

export function GuideBoard({ sections }: { sections: GuideSection[] }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string>(sections[0]?.id ?? "");
  const q = normalizeAr(query.trim());

  const shown = q
    ? sections
        .map((s) => (matches(s, q) ? s : { ...s, parts: s.parts.filter((p) => matches(p, q)) }))
        .filter((s) => matches(s, q) || s.parts.length > 0)
    : sections;

  // القسم الظاهر في الشاشة يُعلَّم في المحتويات
  useEffect(() => {
    if (q) return;
    const els = sections.map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setActive(v.target.id); },
      { rootMargin: "0px 0px -70% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [sections, q]);

  const toc = (
    <ol className="m-0 p-0 list-none flex flex-col">
      {sections.map((s, i) => (
        <li key={s.id}>
          <a href={`#${s.id}`} aria-current={active === s.id ? "true" : undefined}
            className={`flex gap-2 items-start px-3 py-2 min-h-10 rounded-[12px] text-[14px] leading-6 no-underline ${
              active === s.id ? "bg-blue-tint text-blue font-semibold" : "text-navy hover:bg-blue/5 hover:text-navy"}`}>
            <span className="text-muted w-5 flex-none">{i + 1}</span>
            <span>{s.title}</span>
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-4 items-start">
      <aside className="flex flex-col gap-3 lg:sticky lg:top-3">
        <label className="relative block">
          <span className="sr-only">ابحث في الدليل</span>
          <Icon name="search" size={18} className="absolute top-1/2 -translate-y-1/2 start-3 text-muted pointer-events-none" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث: فاتورة، حضور، إغلاق…" className="ps-10" type="search" />
        </label>
        <nav aria-label="محتويات الدليل" className="hidden lg:block rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-2 max-h-[calc(100dvh-160px)] overflow-y-auto">
          {toc}
        </nav>
        <details className="lg:hidden rounded-[24px] bg-surface shadow-[var(--shadow-card)]">
          <summary className="min-h-11 px-4 flex items-center gap-2 cursor-pointer font-semibold text-[15px] list-none">
            <Icon name="menu" size={18} className="text-blue" />
            المحتويات
            <Icon name="chevron-down" size={16} className="ms-auto text-muted" />
          </summary>
          <div className="px-2 pb-2">{toc}</div>
        </details>
      </aside>

      <div className="flex flex-col gap-4 min-w-0">
        {q && (
          <p className="m-0 text-[14px] text-muted" role="status">
            {shown.length === 0 ? "لا نتائج. جرّب كلمة أخرى، أو أرسل سؤالك من زر «اقترح»." : `النتائج في ${shown.length === 1 ? "قسم واحد" : shown.length === 2 ? "قسمين" : `${shown.length} أقسام`}`}
          </p>
        )}
        {shown.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-4 rounded-[24px] bg-surface shadow-[var(--shadow-card)] p-4 sm:p-6 flex flex-col gap-4">
            <h2 className="m-0 font-display text-[22px] leading-8 font-semibold">{s.title}</h2>
            <Body body={s.body} />
            {s.parts.map((p) => (
              <div key={p.id} id={p.id} className="scroll-mt-4 border-t border-line pt-4 flex flex-col gap-3">
                <h3 className="m-0 text-[18px] font-semibold">{p.title}</h3>
                <Body body={p.body} />
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

function Body({ body }: { body: string }) {
  if (!body) return null;
  const { how, why } = splitWhy(body);
  return (
    <>
      {how && <Md text={how} />}
      {why && <Why md={why} />}
    </>
  );
}

export function Why({ md, title }: { md: string; title?: string }) {
  return (
    <div className="rounded-[12px] bg-blue-tint p-3 sm:p-4 flex gap-3">
      <Icon name="idea" size={20} className="text-blue flex-none mt-1" />
      <div className="flex flex-col gap-1 min-w-0">
        <b className="text-[14px] text-blue">{title ? `لماذا: ${title}` : "لماذا"}</b>
        <Md text={md} />
      </div>
    </div>
  );
}
