// Cron CHAT WEBSITE (28/10/2026) — mỗi phút: gọi `viec=ds` lấy 200 cuộc chat mới nhất để bù khi webhook lỗi
// (tài liệu shop: "nên gọi viec=ds mỗi 30–60 giây"), và tự đăng ký địa chỉ webhook của CRM với web
// (lần đầu sau khi app khởi động, rồi 6 giờ/lần — gọi lại không sao). KHÔNG gọi `viec=xem` ở đây vì web
// sẽ đánh dấu đã đọc — tin đầy đủ chỉ kéo khi nhân viên mở cuộc chat.
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { duAnWeb } from "@/lib/web-ket-noi-db";
import { chatWebSanSang, dangKyWebhookWeb, dsPhienWeb } from "@/lib/web-chat";
import { luuPhien } from "@/lib/web-chat-db";

function secretMatches(given: string, expected: string): boolean {
  const g = Buffer.from(given);
  const e = Buffer.from(expected);
  return g.length === e.length && timingSafeEqual(g, e);
}

let dangKyLuc = 0;

export async function GET(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected || !secretMatches(req.headers.get("authorization") ?? "", `Bearer ${expected}`)) return jsonError(401, "unauthorized");
  if (!chatWebSanSang()) return NextResponse.json({ ok: false, boQua: "chua_co_CHAT_API_KEY" });
  const duAn = await duAnWeb();
  if (!duAn) return NextResponse.json({ ok: false, boQua: "chua_cau_hinh_job" });
  try {
    let webhook = "";
    if (Date.now() - dangKyLuc > 6 * 3_600_000) {
      const goc = process.env.APP_URL || "https://crm.huongchatkids.com";
      await dangKyWebhookWeb(`${goc.replace(/\/$/, "")}/api/webhook/web-chat`);
      dangKyLuc = Date.now();
      webhook = "da_dang_ky";
    }
    const ds = await dsPhienWeb();
    for (const p of ds) await luuPhien(duAn.id, p);
    await ghiNhipCron("web-chat", true, `${ds.length} cuộc chat${webhook ? " · đăng ký webhook" : ""}`);
    return NextResponse.json({ ok: true, soPhien: ds.length, webhook });
  } catch (e) {
    await ghiNhipCron("web-chat", false, (e as Error).message.slice(0, 200));
    return NextResponse.json({ ok: false, loi: (e as Error).message.slice(0, 200) });
  }
}
