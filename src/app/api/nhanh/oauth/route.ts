import { NextRequest } from "next/server";

/**
 * Callback OAuth Nhanh.vn (app 77939). Nhanh redirect về đây kèm ?accessCode=...
 * Trang này CHỈ hiện accessCode + businessId để dán lại (accessCode sống 10 phút,
 * dùng 1 lần). KHÔNG lưu gì. Bước đổi accessCode → accessToken làm ở server (cần secretKey).
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const accessCode = sp.get("accessCode") ?? "";
  const businessId = sp.get("businessId") ?? "";
  const all = [...sp.entries()]
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nhanh.vn OAuth · HC CRM</title>
<style>
 body{font-family:system-ui,-apple-system,"Be Vietnam Pro",sans-serif;max-width:640px;margin:40px auto;padding:0 16px;color:#0f172a;background:#f8fafc}
 .card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
 h1{font-size:18px;margin:0 0 4px} .muted{color:#64748b;font-size:14px;margin:0 0 16px}
 label{font-size:12px;color:#64748b;text-transform:uppercase;letter-spacing:.05em}
 .val{font-family:ui-monospace,monospace;font-size:15px;font-weight:600;word-break:break-all;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin:4px 0 16px}
 .ok{color:#16a34a} .warn{color:#d97706}
 pre{font-size:12px;color:#64748b;white-space:pre-wrap;word-break:break-all}
</style></head><body><div class="card">
${accessCode
      ? `<h1 class="ok">✓ Đã cấp quyền Nhanh.vn</h1>
<p class="muted">Copy accessCode dưới đây gửi lại cho trợ lý (sống 10 phút, dùng 1 lần).</p>
<label>accessCode</label><div class="val">${esc(accessCode)}</div>
${businessId ? `<label>businessId</label><div class="val">${esc(businessId)}</div>` : ""}`
      : `<h1 class="warn">Chưa thấy accessCode</h1>
<p class="muted">Nhanh chưa trả accessCode. Kiểm tra returnLink có khớp Redirect URL đã đăng ký trong app 77939 không.</p>`}
<label>Toàn bộ tham số nhận được</label><pre>${esc(all || "(trống)")}</pre>
</div></body></html>`;

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
