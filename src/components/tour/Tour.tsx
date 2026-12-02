"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { TOURS, WELCOME_KEY, tourKeyFor, type TourKey, type TourStep, type TourTarget } from "@/lib/tour";

type Ctx = { start: (keys: TourKey[]) => void; enabled: boolean };
const TourCtx = createContext<Ctx>({ start: () => {}, enabled: false });
export const useTour = () => useContext(TourCtx);

// ---------------------------------------------------------------- إيجاد العنصر

const visible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
};
const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
const outsideTabs = (el: Element) => !el.closest('[aria-label="تبويبات المشروع"]');

function resolve(t?: TourTarget): HTMLElement | null {
  if (!t) return null;
  for (const sel of t.css ?? []) {
    try {
      const el = [...document.querySelectorAll<HTMLElement>(sel)].find(visible);
      if (el) return el;
    } catch { /* محدد غير مدعوم في المتصفح */ }
  }
  const main = document.querySelector("main") ?? document.body;
  if (t.heading) {
    const h = [...main.querySelectorAll<HTMLElement>("h1, h2, h3")].find((e) => visible(e) && text(e).startsWith(t.heading!));
    if (h) return t.self ? h : (h.closest<HTMLElement>("section") ?? h.parentElement);
  }
  if (t.button) {
    const b = [...main.querySelectorAll<HTMLElement>("button, a, [role=tab], summary")]
      .find((e) => visible(e) && outsideTabs(e) && text(e).startsWith(t.button!));
    if (b) return b;
  }
  return null;
}

// ---------------------------------------------------------------- المزوّد

export function TourProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const pathname = usePathname();
  // الجولة مربوطة بصفحتها: الانتقال لصفحة أخرى يوقفها
  const [run, setRun] = useState<{ path: string; steps: TourStep[] } | null>(null);
  const steps = run && run.path === pathname ? run.steps : null;
  const setSteps = (s: TourStep[] | null) => setRun(s ? { path: window.location.pathname, steps: s } : null);
  const [welcome, setWelcome] = useState(false);

  const start = useCallback((keys: TourKey[]) => {
    setWelcome(false);
    try { localStorage.setItem(WELCOME_KEY, "1"); } catch {}
    const all = keys.flatMap((k) => TOURS[k].steps);
    // ما لا يخص دورك أو لا يظهر الآن يُتخطى
    const ok = all.filter((s) => !s.target || resolve(s.target));
    if (ok.length) setRun({ path: window.location.pathname, steps: ok });
  }, []);

  // بطاقة الترحيب: مرة واحدة عند أول دخول
  useEffect(() => {
    if (!enabled) return;
    let seen = true;
    try { seen = localStorage.getItem(WELCOME_KEY) === "1"; } catch {}
    if (seen) return;
    const t = setTimeout(() => setWelcome(true), 900);
    return () => clearTimeout(t);
  }, [enabled]);

  const later = () => {
    setWelcome(false);
    try { localStorage.setItem(WELCOME_KEY, "1"); } catch {}
  };
  const page = tourKeyFor(pathname);

  return (
    <TourCtx.Provider value={{ start, enabled }}>
      {children}
      {welcome && !steps && (
        <div role="dialog" aria-labelledby="tour-welcome-title"
          className="no-print fixed z-[900] bottom-3 start-3 end-3 sm:end-auto sm:w-[360px] rounded-[24px] bg-surface text-navy shadow-[var(--shadow-pop)] p-4 flex flex-col gap-3 motion-rise">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-[12px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
              <Icon name="help" size={22} />
            </span>
            <div className="flex flex-col gap-1">
              <h2 id="tour-welcome-title" className="m-0 font-display text-[17px] font-semibold">أول مرة هنا؟</h2>
              <p className="m-0 text-[14px] leading-6 text-muted">جولة قصيرة تعرّفك على الموقع وهذه الصفحة. وتقدر ترجع لها أي وقت من زر «مساعدة».</p>
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="ghost" onClick={later}>لاحقاً</Button>
            <Button onClick={() => start(page ? ["general", page] : ["general"])}>
              <Icon name="forward" size={18} />
              خذ الجولة
            </Button>
          </div>
        </div>
      )}
      {steps && <TourRunner steps={steps} onClose={() => setSteps(null)} />}
    </TourCtx.Provider>
  );
}

// ---------------------------------------------------------------- تشغيل الخطوات

type Box = { top: number; left: number; width: number; height: number };
const PAD = 6;

function TourRunner({ steps, onClose }: { steps: TourStep[]; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [vw, setVw] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [cardH, setCardH] = useState(0);
  const step = steps[i];
  const last = i === steps.length - 1;

  // قِس العنصر، وتابعه مع التمرير وتغيّر الحجم
  useLayoutEffect(() => {
    const el = resolve(step.target);
    const mobile = window.innerWidth < 640;
    if (el) {
      const r = el.getBoundingClientRect();
      const tall = r.height > window.innerHeight * 0.45;
      const old = el.style.scrollMarginTop;
      el.style.scrollMarginTop = "84px";
      el.scrollIntoView({ block: mobile || tall ? "start" : "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      el.style.scrollMarginTop = old;
    }
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        setVw(window.innerWidth);
        if (!el || !el.isConnected) return setBox(null);
        const r = el.getBoundingClientRect();
        const top = Math.max(r.top - PAD, 4);
        const bottom = Math.min(r.bottom + PAD, window.innerHeight - 4);
        setBox({ top, left: Math.max(r.left - PAD, 4), width: Math.min(r.width + PAD * 2, window.innerWidth - 8), height: Math.max(bottom - top, 0) });
      });
    };
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    const t = setTimeout(measure, 450);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); window.removeEventListener("scroll", measure, true); window.removeEventListener("resize", measure); };
  }, [step]);

  useLayoutEffect(() => { if (card.current) setCardH(card.current.offsetHeight); }, [step, vw]);
  useEffect(() => { next.current?.focus({ preventScroll: true }); }, [i]);

  // لوحة المفاتيح: Esc يغلق، والأسهم تتنقل (يسار = التالي في العربية)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && !last) setI((x) => x + 1);
      else if (e.key === "ArrowRight" && i > 0) setI((x) => x - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, last, onClose]);

  // مكان البطاقة: تحت العنصر إن وسعت، وإلا فوقه، وعلى الجوال في أسفل الشاشة
  const mobile = vw > 0 && vw < 640;
  const W = Math.min(360, vw - 24);
  let style: React.CSSProperties;
  if (mobile || !box) {
    style = mobile ? { left: 12, right: 12, bottom: 12 } : { left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: W };
  } else {
    const below = box.top + box.height + 12;
    const fitsBelow = below + cardH + 12 < window.innerHeight;
    const above = box.top - cardH - 12;
    const top = fitsBelow ? below : above > 12 ? above : Math.max(12, window.innerHeight - cardH - 12);
    // محاذاة يمين البطاقة مع يمين العنصر (اتجاه عربي)
    const right = Math.min(Math.max(box.left + box.width, W + 12), vw - 12);
    style = { top, left: right - W, width: W };
  }

  return (
    <div className="no-print fixed inset-0 z-[1000]" dir="rtl">
      {/* يمنع الضغط على الصفحة أثناء الجولة */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} aria-hidden />
      {box ? (
        <div aria-hidden className="absolute rounded-[16px] transition-all duration-200 pointer-events-none"
          style={{ ...box, boxShadow: "0 0 0 3px var(--color-orange), 0 0 0 9999px rgba(19, 33, 68, 0.6)" }} />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-[rgba(19,33,68,0.55)]" />
      )}
      <div ref={card} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body"
        className="absolute rounded-[24px] bg-surface text-navy shadow-[var(--shadow-pop)] p-4 flex flex-col gap-3" style={style}>
        <div className="flex items-start gap-2">
          <div className="flex-1 flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-blue">{steps.length > 1 ? `${i + 1} من ${steps.length}` : "جولة"}</span>
            <h2 id="tour-title" className="m-0 font-display text-[17px] leading-7 font-semibold">{step.title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="إنهاء الجولة"
            className="w-10 h-10 -mt-1 -me-1 rounded-[12px] inline-flex items-center justify-center text-muted hover:bg-soft cursor-pointer flex-none">
            <Icon name="close" size={20} />
          </button>
        </div>
        <p id="tour-body" className="m-0 text-[15px] leading-7">{step.body}</p>
        <div className="flex items-center gap-2">
          <span className="flex gap-1 me-auto" aria-hidden>
            {steps.length > 1 && steps.length <= 14 && steps.map((_, k) => (
              <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-4 bg-blue" : "w-1.5 bg-line"}`} />
            ))}
          </span>
          {i > 0 && <Button variant="ghost" onClick={() => setI(i - 1)}>السابق</Button>}
          <Button ref={next} onClick={() => (last ? onClose() : setI(i + 1))}>
            {last ? "إنهاء" : "التالي"}
            {!last && <Icon name="forward" size={18} />}
          </Button>
        </div>
      </div>
    </div>
  );
}
