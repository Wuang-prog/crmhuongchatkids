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
      // connect.facebook.net: SDK dang nhap Facebook (nut noi page o /settings/channels)
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://connect.facebook.net",
      "style-src 'self' 'unsafe-inline'",
      // fbcdn/pancake: ảnh đính kèm khách gửi trong hộp thư Facebook.
      "img-src 'self' data: blob: https://*.fbcdn.net https://*.pancake.vn https://pos.nvncdn.com https://cf.shopee.vn https://bucket.nhanh.vn https://*.ibyteimg.com https://*.zdn.vn https://*.zadn.vn",
      "font-src 'self' data:",
      // Video khách gửi qua Zalo OA phát trong hộp thư (02/12/2026).
      "media-src 'self' blob: https://*.zdn.vn https://*.zadn.vn",
      "connect-src 'self' https://graph.facebook.com https://connect.facebook.net",
      // Cua so bat len cua Facebook nam trong frame cua chinh no
      "frame-src https://www.facebook.com https://staticxx.facebook.com",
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
  // Nhập kho bằng file Excel (19/10/2026, kho/nhap-file-actions.ts) — file ≤ 2 MB qua server action (mặc định 1 MB).
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
