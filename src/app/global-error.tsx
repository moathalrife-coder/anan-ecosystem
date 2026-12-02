"use client";

/** آخر حماية: خطأ في هيكل الموقع نفسه. بلا مكونات الموقع لأنها قد تكون سبب الخطأ */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="ar" dir="rtl">
      <body style={{ margin: 0, minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", background: "#f3f6fb", fontFamily: "system-ui, sans-serif", color: "#1b2d52" }}>
        <div style={{ background: "#fff", borderRadius: 16, padding: 24, maxWidth: 420, margin: 16, textAlign: "center", boxShadow: "0 1px 3px rgba(20,32,43,.12)" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>تعذّر فتح منظومة عنان</h1>
          <p style={{ fontSize: 14, lineHeight: "22px", color: "#5b6478", margin: "0 0 16px" }}>حدث خطأ غير متوقع. جرّب مرة أخرى بعد قليل.</p>
          <button onClick={reset} style={{ background: "#325faf", color: "#fff", border: 0, borderRadius: 999, padding: "10px 22px", fontSize: 15, cursor: "pointer" }}>حاول مرة أخرى</button>
        </div>
      </body>
    </html>
  );
}
