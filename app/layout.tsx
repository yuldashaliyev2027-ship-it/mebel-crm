import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mebel CRM",
  description: "Buyurtma asosida mebel sotuvchilar uchun CRM: lid, buyurtma, zavod, yetkazish, pul.",
  appleWebApp: { title: "Mebel CRM", capable: true },
};

export const viewport: Viewport = { themeColor: "#111827" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uz">
      <body>{children}</body>
    </html>
  );
}
