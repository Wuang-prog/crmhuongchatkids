import type { NextConfig } from "next";

// Header bảo mật cơ bản (vá 🟡 audit). Áp cho mọi route.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
  // CSP ở chế độ REPORT-ONLY (KHÔNG enforce → không rủi ro sập trang) để quan sát
  // vi phạm trước; sau khi xác nhận sạch, đổi key sang "Content-Security-Policy".
  {
    key: "Content-Security-Policy-Report-Only",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self' https://graph.facebook.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false, // ẩn X-Powered-By: Next.js
  // Build standalone để deploy VPS (chuyển khỏi Vercel 04/08/2026) — chỉ cần
  // upload .next/standalone + static, không cần node_modules trên server.
  output: "standalone",
  // App KHÔNG dùng next/image ở bất kỳ đâu (đã grep toàn src), nhưng Next vẫn mở sẵn
  // endpoint /_next/image chạy qua sharp → dính 4 CVE libvips (GHSA-f88m-g3jw-g9cj) mà
  // bản Next mới nhất 16.2.11 chưa vá (npm audit fix --force sẽ hạ Next về 9.3.3 —
  // không chấp nhận được). Tắt tối ưu ảnh = cắt hẳn code path đó, không mất tính năng nào.
  images: { unoptimized: true },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
