import { AnanLoader } from "@/components/brand/AnanLogo";

/** أثناء التحميل: رمز عنان والنقطة تقفز فوق العين */
export default function Loading() {
<<<<<<< HEAD
  const bar = "rounded-[12px] bg-soft motion-safe:animate-pulse";
=======
>>>>>>> origin/claude/project-thread-7cf0ay
  return (
    <main className="flex-1 min-w-0 flex items-center justify-center min-h-[50dvh]" aria-busy="true">
      <AnanLoader />
    </main>
  );
}
