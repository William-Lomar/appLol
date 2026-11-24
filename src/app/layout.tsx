import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AppToaster } from "@/components/Toasts";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "LoL Painel",
  description: "Painel pessoal de League of Legends com dados do OP.GG",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "LoL Painel", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#070b14",
  // Lets env(safe-area-inset-*) report the notch and home-indicator areas on iPhone.
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        {children}
        <AppToaster />
      </body>
    </html>
  );
}
