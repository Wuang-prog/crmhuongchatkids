import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";

/**
 * Callback OAuth Nhanh.vn (app 77954 — app prod thật; env DEV local dùng app test 77939).
 * Nhanh redirect về đây kèm ?accessCode=... (sống 10 phút, dùng 1 LẦN).
 *
 * ĐỔI TOKEN v3 NGAY TRÊN SERVER: dùng NHANH_SECRET_KEY (Sensitive, chỉ có ở env
 * Production — KHÔNG bao giờ rời server) đổi accessCode → accessToken v3, rồi gọi thử
 * 1 endpoint read-only để chứng minh flow v3 chạy. accessToken v3 CHỈ hiện cho ADMIN
 * đang đăng nhập (gate theo phiên) để copy set env NHANH_ACCESS_TOKEN_V3 — KHÔNG lộ ra
 * trang public. Token v2 KHÔNG dùng được cho v3 (ERR_INVALID_VERSION), nên phải token riêng.
 */
const NHANH_V3_BASE = "https://pos.open.nhanh.vn/v3.0";

const esc = (s: string) =>
  s.replace(
    /[&<>"]/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string,
  );

async function exchangeAndTest(accessCode: string): Promise<string> {
  const appId = process.env.NHANH_APP_ID;
  const secretKey = process.env.NHANH_SECRET_KEY;
  if (!appId || !secretKey) {
    return `<div class="warn">Server thiếu NHANH_APP_ID / NHANH_SECRET_KEY (Sensitive chỉ có ở Production).</div>`;
  }

  let tokenResp: unknown = null;
  let token = "";
  try {
    const r = await fetch(
      `${NHANH_V3_BASE}/app/getaccesstoken?appId=${encodeURIComponent(appId)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessCode, secretKey }),
        cache: "no-store",
      },
    );
    tokenResp = await r.json().catch(() => null);
    const j = (tokenResp ?? {}) as {
      data?: { accessToken?: string; access_token?: string };
      accessToken?: string;
    };
    token = j.data?.accessToken || j.accessToken || j.data?.access_token || "";
  } catch (e) {
    return `<div class="warn">Lỗi gọi getaccesstoken: ${esc(String(e))}</div>`;
  }

  if (!token) {
    // Không lấy được token → dán raw response (không chứa token) để chẩn đoán.
    return `<div class="warn">Đổi accessToken v3 THẤT BẠI.</div>
<label>Response getaccesstoken</label><pre>${esc(JSON.stringify(tokenResp))}</pre>`;
  }

  // Test 1 endpoint read-only v3 để chứng minh token + auth header chạy.
  let carrierBlock = "";
  try {
    const cr = await fetch(`${NHANH_V3_BASE}/shipping/carrier`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: token },
      body: JSON.stringify({}),
      cache: "no-store",
    });
    const cj = await cr.json().catch(async () => ({
      _text: (await cr.text().catch(() => "")).slice(0, 300),
    }));
    carrierBlock = `<label>Test POST /v3.0/shipping/carrier</label><pre>HTTP ${cr.status}\n${esc(
      JSON.stringify(cj).slice(0, 1500),
    )}</pre>`;
  } catch (e) {
    carrierBlock = `<label>Test carrier</label><pre>Lỗi: ${esc(String(e))}</pre>`;
  }

  const masked = "…" + token.slice(-6) + ` (dài ${token.length})`;
  const user = await getCurrentUser().catch(() => null);
  const isAdmin = user?.role === "admin";
  const tokenBlock = isAdmin
    ? `<label>accessToken v3 (CHỈ admin thấy — copy gửi trợ lý để set env NHANH_ACCESS_TOKEN_V3)</label>
<div class="val">${esc(token)}</div>`
    : `<div class="warn">Đăng nhập CRM bằng tài khoản <b>admin</b> (cùng trình duyệt) rồi cấp quyền lại để thấy token đầy đủ. Hiện chỉ hiện rút gọn: <b>${esc(masked)}</b></div>`;

  return `<div class="ok">✓ Đổi accessToken v3 THÀNH CÔNG (${esc(masked)})</div>
${carrierBlock}
${tokenBlock}`;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const accessCode = sp.get("accessCode") ?? "";
  const businessId = sp.get("businessId") ?? "";
  const all = [...sp.entries()].map(([k, v]) => `${k}=${v}`).join("\n");

  const body = accessCode
    ? await exchangeAndTest(accessCode)
    : `<h1 class="warn">Chưa thấy accessCode</h1>
<p class="muted">Nhanh chưa trả accessCode. Kiểm tra returnLink có khớp Redirect URL đã đăng ký trong app 77954 không.</p>`;

  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nhanh.vn OAuth v3 · HC CRM</title>
<style>
 body{font-family:system-ui,-apple-system,"Be Vietnam Pro",sans-serif;max-width:680px;margin:40px auto;padding:0 16px;color:#0f172a;background:#f8fafc}
 .card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
 h1{font-size:18px;margin:0 0 4px} .muted{color:#64748b;font-size:14px;margin:0 0 16px}
 label{font-size:12px;color:#64748b;text-transform:uppercase;letter-spacing:.05em}
 .val{font-family:ui-monospace,monospace;font-size:14px;font-weight:600;word-break:break-all;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin:4px 0 16px}
 .ok{color:#16a34a;font-weight:600;margin:0 0 12px} .warn{color:#d97706;margin:8px 0}
 pre{font-size:12px;color:#334155;white-space:pre-wrap;word-break:break-all;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin:4px 0 16px}
</style></head><body><div class="card">
<h1>Nhanh.vn OAuth · API v3</h1>
<p class="muted">Đổi accessCode → accessToken v3 trên server (secret không rời server) + test read-only.</p>
${body}
${businessId ? `<label>businessId</label><div class="val">${esc(businessId)}</div>` : ""}
<label>Tham số nhận được</label><pre>${esc(all || "(trống)")}</pre>
</div></body></html>`;

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
