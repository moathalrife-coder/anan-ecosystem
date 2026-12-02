/** هيكل الصفحة أثناء التحميل: بلاطة العنوان ثم بطاقات، بنفس أماكنها */
export default function Loading() {
  const bar = "rounded-[12px] bg-soft motion-safe:animate-pulse";
  return (
    <main className="flex-1 min-w-0 flex flex-col gap-6" aria-busy="true" aria-label="جارٍ التحميل">
      <div className="bg-surface rounded-[16px] shadow-[var(--shadow-card)] p-6 flex flex-col gap-3">
        <div className={`${bar} h-4 w-32`} />
        <div className={`${bar} h-8 w-64 max-w-full`} />
        <div className={`${bar} h-4 w-80 max-w-full`} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="bg-surface rounded-[16px] shadow-[var(--shadow-card)] p-5 flex flex-col gap-3">
            <div className={`${bar} h-8 w-16`} />
            <div className={`${bar} h-4 w-28`} />
          </div>
        ))}
      </div>
      <div className="bg-surface rounded-[16px] shadow-[var(--shadow-card)] p-5 flex flex-col gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <div className={`${bar} h-10 w-10 flex-none`} />
            <div className="flex-1 flex flex-col gap-2">
              <div className={`${bar} h-4 w-1/2`} />
              <div className={`${bar} h-3 w-1/3`} />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">جارٍ التحميل…</span>
    </main>
  );
}
