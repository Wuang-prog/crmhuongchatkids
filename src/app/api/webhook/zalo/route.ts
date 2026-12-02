import { after, NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/db";
import { channelAccounts, conversations } from "@/db/schema";
import { keoTinZaloCuaHoiThoai, keoZaloMotOA } from "@/lib/hop-thu-zalo";
import { guiTinMoiNgay } from "@/lib/thong-bao/quet";
import { ghiNhipCron } from "@/lib/cron-heartbeat";

// ════════════════════════════════════════════════════════════════════════════
// WEBHOOK ZALO OA — tin khách về TỨC THÌ thay vì chờ cron `keo-hoi-thoai` mỗi phút
// (02/12/2026, chủ: "muốn tin nhắn Zalo OA về tức thời").
//
// Khai ở developers.zalo.me › ứng dụng › Webhook: URL https://crm.huongchatkids.com/api/webhook/zalo
// + bật các sự kiện user_send_* (và oa_send_* để tin trả lời gửi từ app Zalo OA cũng hiện).
//
// Giống webhook Pancake: NỘI DUNG KHÔNG LẤY TỪ PAYLOAD. Webhook chỉ là tín hiệu "OA X, khách Y vừa có tin" → CRM tự
// kéo lại bằng API Zalo (token của OA). Payload giả cùng lắm gây một lượt kéo thừa, không ghi được chữ nào.
// Chữ ký: Zalo gửi header `X-ZEvent-Signature: mac=<sha256(app_id + thân + timestamp + OA Secret Key)>`. Có
// `ZALO_OA_SECRET_KEY` trong .env (lấy ở trang Webhook của ứng dụng) thì kiểm, sai → 401; chưa có thì bỏ qua kiểm.
// Trả 200 NGAY, việc kéo chạy sau (`after`).
// ════════════════════════════════════════════════════════════════════════════

function chuKyDung(raw: string, j: Record<string, unknown>, header: string | null): boolean {
  const khoa = process.env.ZALO_OA_SECRET_KEY;
  if (!khoa) return true;
  if (!header) return false;
  const mac = createHash("sha256")
    .update(`${String(j.app_id ?? "")}${raw}${String(j.timestamp ?? "")}${khoa}`)
    .digest("hex");
  const a = Buffer.from(header.trim().replace(/^mac=/i, "").toLowerCase());
  const b = Buffer.from(mac);
  return a.length === b.length && timingSafeEqual(a, b);
}

const idCua = (x: unknown) => {
  const v = (x as Record<string, unknown> | undefined)?.id;
  return v == null ? "" : String(v);
};

/** Zalo có thể gọi GET khi kiểm URL — 200 là đủ. */
export async function GET() {
  return NextResponse.json({ ok: true, dich_vu: "hc-crm", kenh: "zalo_oa" });
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: true, boQua: "khong_phai_json" });
  }
  if (!chuKyDung(raw, j, req.headers.get("x-zevent-signature"))) {
    await ghiNhipCron("webhook-zalo", false, "sai chữ ký");
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const su = String(j.event_name ?? "");
  const tuKhach = su.startsWith("user_");
  const tuOA = su.startsWith("oa_send");
  // Tin khách: sender = khách, recipient = OA. Tin OA gửi: ngược lại.
  const oaId = String(j.oa_id ?? "") || (tuKhach ? idCua(j.recipient) : idCua(j.sender));
  const khachId = tuKhach ? idCua(j.sender) : tuOA ? idCua(j.recipient) : "";
  await ghiNhipCron("webhook-zalo", true, `${su || "?"} · OA ${oaId || "?"}`);
  if (!oaId || !(su.startsWith("user_send") || tuOA)) {
    return NextResponse.json({ ok: true, boQua: su || "khong_ro_loai" });
  }

  after(async () => {
    try {
      const tk = await db.query.channelAccounts.findFirst({
        where: and(
          eq(channelAccounts.kenh, "zalo_oa"),
          eq(channelAccounts.externalId, oaId),
          eq(channelAccounts.active, true),
        ),
        columns: { id: true, ten: true },
      });
      if (!tk) return; // OA lạ — không làm gì, không log payload.
      const t0 = Date.now();
      // Kéo 10 hội thoại mới nhất (tin vừa tới nằm đầu danh sách) → cập nhật tin cuối / ai chờ ai.
      await keoZaloMotOA(tk.id, 10);
      const ht = khachId
        ? await db.query.conversations.findFirst({
            where: and(eq(conversations.channelAccountId, tk.id), eq(conversations.khachExternalId, khachId)),
            columns: { id: true },
          })
        : undefined;
      const tinMoi = ht ? await keoTinZaloCuaHoiThoai(ht.id, 10) : 0;
      const daBao = tuKhach ? await guiTinMoiNgay() : 0;
      console.log(`[webhook zalo] ${tk.ten}: ${su} · ${Date.now() - t0}ms · +${tinMoi} tin · báo ${daBao} máy`);
    } catch (e) {
      console.error("[webhook zalo]", e instanceof Error ? e.message : e);
    }
  });

  return NextResponse.json({ ok: true });
}
