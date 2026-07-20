// Webhook nhận cập nhật trạng thái đơn từ Nhanh.vn.
// Xác thực: Nhanh gửi `webhooksVerifyToken` TRONG BODY (không phải header) —
// đối chiếu với env NHANH_WEBHOOK_TOKEN (16–128 ký tự chữ-số, khai báo khi tạo app).
//
// KHUNG: shape payload cần đối chiếu lại tài liệu Nhanh (mục Đơn hàng/webhook)
// khi go-live. Hiện đọc orderId + trạng thái ở các vị trí phổ biến.
import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, shippingOrders } from "@/db/schema";
import { jsonError } from "@/lib/api";
import { mapNhanhStatus } from "@/lib/nhanh";
import { SHIPPING_META, type ShippingStatusValue } from "@/lib/shipping-meta";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return jsonError(400, "invalid_json");
    const b = body as Record<string, unknown>;

    // Xác thực token. BẮT BUỘC cấu hình NHANH_WEBHOOK_TOKEN trước khi go-live —
    // nếu không, endpoint công khai này có thể bị giả mạo trạng thái giao.
    const expected = process.env.NHANH_WEBHOOK_TOKEN;
    if (expected) {
      const given = String(b.webhooksVerifyToken ?? "");
      if (given !== expected) return jsonError(401, "invalid_token");
    } else {
      console.warn(
        "[nhanh webhook] NHANH_WEBHOOK_TOKEN chưa cấu hình — endpoint đang KHÔNG xác thực (chỉ chấp nhận ở dev/mock).",
      );
    }

    // orderId Nhanh có thể nằm ở b.orderId hoặc b.data.orderId
    const data = (b.data ?? b) as Record<string, unknown>;
    const nhanhOrderId =
      b.orderId != null
        ? String(b.orderId)
        : data.orderId != null
          ? String(data.orderId)
          : null;
    if (!nhanhOrderId) return jsonError(400, "order_id_required");

    const rawStatus = data.statusCode ?? data.status ?? b.status;
    const status: ShippingStatusValue = mapNhanhStatus(rawStatus);

    const order = await db.query.shippingOrders.findFirst({
      where: eq(shippingOrders.nhanhOrderId, nhanhOrderId),
      orderBy: desc(shippingOrders.createdAt),
    });
    // Không tìm thấy đơn (vd đơn tạo ngoài CRM) → 200 để Nhanh không retry mãi.
    if (!order) return NextResponse.json({ ok: true, ignored: true });

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(shippingOrders)
        .set({
          status,
          rawResponse: body as object,
          updatedAt: now,
          ...(status === "da_giao" ? { shippedAt: now } : {}),
        })
        .where(eq(shippingOrders.id, order.id));

      await tx.insert(leadActivities).values({
        leadId: order.leadId,
        userId: null,
        type: "note",
        content: `Nhanh cập nhật đơn ${nhanhOrderId}: ${SHIPPING_META[status].label}`,
      });

      // Giao thành công → ghi ngày giao trên lead (resale lọc theo delivered_at)
      if (status === "da_giao") {
        await tx
          .update(leads)
          .set({ deliveredAt: now, updatedAt: now })
          .where(and(eq(leads.id, order.leadId)));
      }
    });

    return NextResponse.json({ ok: true, status });
  } catch (e) {
    console.error("nhanh webhook error:", e);
    return jsonError(500, "internal_error");
  }
}
