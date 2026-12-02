import { AnanLoader } from "@/components/brand/AnanLogo";

/** أثناء التحميل: رمز عنان والنقطة تقفز فوق العين */
export default function Loading() {
  return (
    <main className="flex-1 min-w-0 flex items-center justify-center min-h-[50dvh]" aria-busy="true">
      <AnanLoader />
    </main>
  );
}
