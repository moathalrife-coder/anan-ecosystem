"use client";

import { useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { getHelpNote } from "@/app/(app)/guide/actions";
import type { HelpNote } from "@/lib/guide";
import { Md } from "./Md";
import { Why } from "./GuideBoard";
import { useTour } from "@/components/tour/Tour";
import { TOURS, tourKeyFor } from "@/lib/tour";

/** زر «؟» في الشريط العلوي: لماذا هذه الصفحة هكذا، من الدليل، مع رابط للشرح الكامل */
export function HelpButton() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<{ path: string; data: HelpNote | null } | null>(null);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  const show = () => {
    setOpen(true);
    if (note?.path === pathname) return;
    setFailed(false);
    start(async () => {
      try { setNote({ path: pathname, data: await getHelpNote(pathname) }); }
      catch { setFailed(true); }
    });
  };
  const data = note?.path === pathname ? note.data : null;
  const tourCtx = useTour();
  const tour = tourKeyFor(pathname);
  const runTour = () => { setOpen(false); setTimeout(() => tourCtx.start(tour ? [tour] : ["general"]), 60); };

  return (
    <>
      <button type="button" onClick={show} aria-label="مساعدة: لماذا هذه الصفحة؟"
        className="inline-flex items-center justify-center gap-2 min-h-10 min-w-10 lg:px-3 rounded-[12px] text-white font-semibold text-[14px] hover:bg-white/10 cursor-pointer">
        <Icon name="help" size={22} />
        <span className="hidden lg:inline">مساعدة</span>
      </button>
      {open && (
        <Modal open onClose={() => setOpen(false)} icon="help"
          title={data ? data.title : "مساعدة"} subtitle="لماذا صُمّمت هذه الصفحة هكذا"
          footer={
            <>
              <ButtonLink variant="ghost" href={data ? `/guide#${data.id}` : "/guide"} onClick={() => setOpen(false)}>
                <Icon name="book" size={18} />
                الدليل
              </ButtonLink>
              <Button onClick={runTour}>
                <Icon name="forward" size={18} />
                {tour ? TOURS[tour].label : "جولة عامة في الموقع"}
              </Button>
            </>
          }>
          {pending || (!data && !failed && note?.path !== pathname) ? (
            <p className="m-0 text-[15px] text-muted" role="status">لحظة…</p>
          ) : failed || !data ? (
            <p className="m-0 text-[15px]">تعذّر فتح الشرح الآن. افتح «الدليل» من الزر بالأسفل.</p>
          ) : (
            <div className="flex flex-col gap-4">
              {data.lead && <Md text={data.lead} />}
              {data.why.map((w, i) => <Why key={i} md={w.md} title={data.why.length > 1 ? w.title : undefined} />)}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
