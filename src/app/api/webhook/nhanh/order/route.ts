// Webhook nhận cập nhật từ Nhanh.vn: TRẠNG THÁI đơn + SỰ KIỆN THANH TOÁN (COD).
// Xác thực: Nhanh gửi `webhooksVerifyToken` TRONG BODY (không phải header) —
// đối chiếu env NHANH_WEBHOOK_TOKEN (16–128 ký tự chữ-số, khai báo khi tạo app).
//
// Mã trạng thái THẬT (mapNhanhStatus): 60 giao thành công · 61 thất bại · 63/64 hủy ·
// 59 đang chuyển · 56 xác nhận · 40 đóng gói · 54 đơn mới.
//
// COD: HIỆN GIỮ NHẬP TAY (đã chốt với QL). Webhook KHÔNG tự set cod_paid vì tên field
// COD của Nhanh chưa xác nhận với payload thật → chỉ log breadcrumb + lưu rawResponse.
// Sau khi soi payload đơn thật đầu tiên sẽ xác định đúng field rồi mới bật auto.
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, shippingOrders } from "@/db/schema";
import { jsonError } from "@/lib/api";
import { mapNhanhStatus } from "@/lib/nhanh";
import { SHIPPING_META, type ShippingStatusValue } from "@/lib/shipping-meta";

/**
 * Dò tín hiệu CÓ THỂ liên quan "hãng VC hoàn tiền COD về shop" — CHỈ để GHI LOG,
 * KHÔNG tự đánh dấu cod_paid. Lý do: tên field COD của Nhanh CHƯA xác nhận với payload
 * thật; chủ đã chốt "payload không đủ để kết luận → giữ nhập tay". Sau khi thấy payload
 * đơn THẬT đầu tiên (rawResponse đã lưu) sẽ xác định đúng field rồi mới bật auto.
 *
 * LƯU Ý: KHÔNG dùng `moneyTransfer` — đó là tiền khách trả TRƯỚC (prepaid, CRM tự gửi
 * lúc tạo đơn), không phải COD hãng VC hoàn → coi nó là "đã thu COD" sẽ cộng nhầm tiền.
 */
function detectCodHint(
  b: Record<string, unknown>,
  data: Record<string, unknown>,
): string | null {
  const truthyFlag = (v: unknown) =>
    v === true || v === 1 || v === "1" || String(v).toLowerCase() === "true";
  for (const key of ["codPaid", "isCodPaid", "codReceived"]) {
    if (truthyFlag(b[key]) || truthyFlag(data[key])) return key;
  }
  for (const key of ["codTransfer", "carrierCodTransfer", "carrierPaidAmount", "moneyCodPaid"]) {
    const n = Number(b[key] ?? data[key]);
    if (Number.isFinite(n) && n > 0) return `${key}=${n}`;
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return jsonError(400, "invalid_json");
    const b = body as Record<string, unknown>;

    // Xác thực token — FAIL-CLOSED. Endpoint này công khai (proxy bỏ qua /api/webhook/*),
    // nên KHÔNG có token là từ chối luôn (503), tuyệt đối không chạy tiếp — chống giả
    // mạo trạng thái giao + deliveredAt + đối soát tiền. So sánh timing-safe.
    const expected = process.env.NHANH_WEBHOOK_TOKEN;
    if (!expected) {
      console.error(
        "[nhanh webhook] NHANH_WEBHOOK_TOKEN chưa cấu hình — từ chối (fail-closed).",
      );
      return jsonError(503, "webhook_not_configured");
    }
    const given = String(b.webhooksVerifyToken ?? "");
    const ok =
      given.length === expected.length &&
      timingSafeEqual(Buffer.from(given), Buffer.from(expected));
    if (!ok) return jsonError(401, "invalid_token");

    // orderId Nhanh có thể nằm ở b.orderId hoặc b.data.orderId
    const data = (b.data ?? b) as Record<string, unknown>;
    const nhanhOrderId =
      b.orderId != null
        ? String(b.orderId)
        : data.orderId != null
          ? String(data.orderId)
          : null;
    if (!nhanhOrderId) return jsonError(400, "order_id_required");

    const order = await db.query.shippingOrders.findFirst({
      where: eq(shippingOrders.nhanhOrderId, nhanhOrderId),
      orderBy: desc(shippingOrders.createdAt),
    });
    // Không tìm thấy đơn (vd đơn tạo ngoài CRM) → 200 để Nhanh không retry mãi.
    if (!order) return NextResponse.json({ ok: true, ignored: true });

    // ── Trạng thái: chỉ map khi payload thực sự có mã trạng thái ──
    const rawStatus = data.statusCode ?? data.status ?? b.statusCode ?? b.status;
    const hasStatus = rawStatus != null && String(rawStatus).trim() !== "";
    const nextStatus: ShippingStatusValue | null = hasStatus
      ? mapNhanhStatus(rawStatus)
      : null;
    const statusChanged = nextStatus != null && nextStatus !== order.status;

    // ── COD: KHÔNG tự đánh dấu — chỉ log breadcrumb (giữ nhập tay tới khi xác nhận
    //    field thật của Nhanh). Đối soát COD vẫn nhập tay ở /reconcile. ──
    const codHint = detectCodHint(b, data);
    if (codHint) {
      console.info(
        `[nhanh webhook] đơn ${nhanhOrderId} có TÍN HIỆU tiền (${codHint}) — GIỮ nhập tay, ` +
          `chờ đối chiếu field payload thật rồi mới bật auto cod_paid.`,
      );
    }

    const now = new Date();
    const effectiveStatus: ShippingStatusValue = nextStatus ?? order.status;

    // Không đổi trạng thái (retry/ping trùng, hoặc chỉ event thanh toán) → 200, chỉ
    // lưu raw để đối chiếu payload. KHÔNG đụng cod_paid.
    if (!statusChanged) {
      await db
        .update(shippingOrders)
        .set({ rawResponse: body as object, updatedAt: now })
        .where(eq(shippingOrders.id, order.id));
      return NextResponse.json({ ok: true, status: order.status, unchanged: true });
    }

    await db.transaction(async (tx) => {
      await tx
        .update(shippingOrders)
        .set({
          status: nextStatus!,
          // giao thành công lần đầu → mốc hoàn tất (không đè nếu đã có)
          ...(nextStatus === "da_giao" && !order.shippedAt ? { shippedAt: now } : {}),
          rawResponse: body as object,
          updatedAt: now,
        })
        .where(eq(shippingOrders.id, order.id));

      await tx.insert(leadActivities).values({
        leadId: order.leadId,
        userId: null,
        type: "note",
        content: `Nhanh cập nhật đơn ${nhanhOrderId}: ${SHIPPING_META[effectiveStatus].label}`,
      });

      // Giao thành công → ghi ngày giao trên lead (resale lọc theo delivered_at)
      if (nextStatus === "da_giao") {
        await tx
          .update(leads)
          .set({ deliveredAt: now, updatedAt: now })
          .where(and(eq(leads.id, order.leadId)));
      }
    });

    return NextResponse.json({ ok: true, status: effectiveStatus });
  } catch (e) {
    console.error("nhanh webhook error:", e);
    return jsonError(500, "internal_error");
  }
}
