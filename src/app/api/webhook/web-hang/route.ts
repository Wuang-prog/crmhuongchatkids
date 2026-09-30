// TRA HẠNG THEO SĐT cho web huongchatkids.vn (29/09/2026 — chủ chọn "Hạng + % giảm").
// CÔNG KHAI (ai cũng gõ được SĐT người khác) nên CHỈ trả: có phải khách không, hạng, % giảm,
// số đơn đã mua, tên ĐÃ CHE. Không tiền, không địa chỉ, không sản phẩm. Chặn tra dồn dập
// theo IP. Hỗ trợ JSONP (?callback=) vì web tĩnh đang gọi Apps Script bằng JSONP.
import { NextRequest, NextResponse } from "next/server";
import { duAnWeb, hangChoWeb, quaGioiHan } from "@/lib/web-ket-noi-db";
import { ghiNhipCron } from "@/lib/cron-heartbeat";

const NGUON_DUOC_PHEP = /^https:\/\/([a-z0-9-]+\.)*huongchatkids\.(vn|com)$/i;

function tra(req: NextRequest, du: unknown, status = 200): NextResponse {
  const cb = req.nextUrl.searchParams.get("callback");
  if (cb && /^[A-Za-z_$][\w$.]{0,63}$/.test(cb)) {
    return new NextResponse(`/**/${cb}(${JSON.stringify(du)});`, {
      status: 200,
      headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const origin = req.headers.get("origin") ?? "";
  return NextResponse.json(du, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(NGUON_DUOC_PHEP.test(origin) ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
    },
  });
}

export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "?";
  if (quaGioiHan(`hang:${ip}`, 30, 10 * 60_000)) {
    return tra(req, { ok: false, error: "Tra cứu quá nhiều lần, mẹ thử lại sau ít phút nhé" }, 429);
  }
  const sdt = (req.nextUrl.searchParams.get("sdt") ?? "").replace(/[^0-9+]/g, "").replace(/^\+84/, "0");
  if (!/^0\d{9,10}$/.test(sdt)) return tra(req, { ok: false, error: "Số điện thoại chưa đúng" }, 400);
  const duAn = await duAnWeb();
  if (!duAn) return tra(req, { ok: false, error: "chua_cau_hinh" }, 500);
  const kq = await hangChoWeb(duAn.id, sdt);
  await ghiNhipCron("web-hang", true, kq.co ? `hạng ${kq.hang.key}` : "khách mới");
  return tra(req, kq);
}
