import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, IBM_Plex_Mono, Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";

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
  title: "HC CRM",
  description: "CRM quản lý lead telesale",
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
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
      <body className="min-h-dvh">
        <ThemeProvider>
          {children}
          <Toaster position="top-center" richColors />
        </ThemeProvider>
      </body>
    </html>
  );
}
