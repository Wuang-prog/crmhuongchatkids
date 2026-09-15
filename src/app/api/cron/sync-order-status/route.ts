// Cron KÉO TRẠNG THÁI ĐƠN từ Nhanh về (lưới đỡ khi webhook Nhanh không bắn).
//
// Webhook của CRM chạy đúng nhưng Nhanh không gọi (3 ngày 0 request, 05/08/2026) và
// API v3 không có endpoint nào để bật/đọc cấu hình webhook. Không có lưới này thì đơn
// sale lên nằm mãi ở "chờ xác nhận" → sale mất niềm tin, quay về lên đơn tay.
// Chi tiết: src/lib/nhanh-order-status.ts
//
// CHỈ ĐỌC từ Nhanh. Bảo vệ bằng CRON_SECRET giống các cron khác.
import { timingSafeEqual } from "node:crypto";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { banPurchaseDonNhanhConThieu } from "@/lib/capi-inbox";
import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { dongBoTrangThaiDon, donKetLau } from "@/lib/nhanh-order-status";

function secretMatches(given: string, expected: string): boolean {
  const g = Buffer.from(given);
  const e = Buffer.from(expected);
  return g.length === e.length && timingSafeEqual(g, e);
}

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const expected = process.env.CRON_SECRET;
  if (!expected || !secretMatches(auth, `Bearer ${expected}`)) {
    return jsonError(401, "unauthorized");
  }

  const kq = await dongBoTrangThaiDon();
  // Đơn Nhanh vừa thành công (kéo về/đổi trạng thái) → báo Purchase có value lên Meta.
  // Ads Manager HCK 15/09: 157 lượt mua · 0₫ vì đơn lên ở Nhanh không qua CRM.
  const capiDonNhanh = await banPurchaseDonNhanhConThieu(60).catch((e) => ({
    quet: 0,
    gui: 0,
    boQua: 0,
    loi: e instanceof Error ? e.message : String(e),
  }));

  // Đơn kẹt "chờ xác nhận" quá 24h = kho chưa xử lý. Đưa vào kết quả để người trực
  // cron nhìn thấy ngay, thay vì phải tự đi dò. Không tự động làm gì với chúng.
  const ket = await donKetLau({ role: "admin" }, 24);

  await ghiNhipCron("sync-order-status", true);
  return NextResponse.json({
    capiDonNhanh,
    ts: new Date().toISOString(),
    ...kq,
    donKetChoXacNhan: ket.map((d) => ({
      nhanhOrderId: d.nhanhOrderId,
      leadId: d.leadId,
      khach: d.customerName,
      tao: d.createdAt,
    })),
  });
}
