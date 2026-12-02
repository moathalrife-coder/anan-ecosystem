import type { Metadata, Viewport } from "next";
import { Alexandria } from "next/font/google";
import "./globals.css";

// «هوية عنان 2026»: الإسكندرية وحدها للعربي والإنجليزي (عناوين 700، نص 400)
const alexandria = Alexandria({
  variable: "--font-alexandria",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "منظومة عنان", template: "%s · منظومة عنان" },
  description: "منظومة عنان لإدارة المشاريع",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#1b2d52",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl" className={`${alexandria.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
