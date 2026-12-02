import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, IBM_Plex_Mono, Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { SCRIPT_BAT_CAI } from "@/lib/cai-app";
import { MA_XAC_THUC_ZALO, TEN_META_ZALO } from "@/lib/xac-thuc-zalo";

// Cobalt gốc dùng Space Grotesk + JetBrains Mono — không có subset vietnamese,
// thay bằng bộ tương đương có đủ dấu tiếng Việt.
const display = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display-src",
});
const body = Inter({
  subsets: ["vietnamese", "latin"],
  variable: "--font-body-src",
});
const mono = IBM_Plex_Mono({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono-src",
});

export const metadata: Metadata = {
  title: "Hương Chất Kids - CRM",
  description: "Phần mềm quản lý khách hàng chuyên nghiệp",
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
  // Xác thực tên miền với Zalo (lib/xac-thuc-zalo.ts).
  other: { [TEN_META_ZALO]: MA_XAC_THUC_ZALO },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className={cn(display.variable, body.variable, mono.variable)}
    >
      <head>
        {/* Giữ sự kiện cài app của trình duyệt trước khi React dựng (02/12/2026, lib/cai-app.ts). */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_BAT_CAI }} />
      </head>
      <body className="min-h-dvh">
        {children}
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
