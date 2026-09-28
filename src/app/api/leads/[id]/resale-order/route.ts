import { NextRequest, NextResponse, after } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, resaleOrders } from "@/db/schema";
import {
  getMemberProjectIds,
  jsonError,
  parseDateField,
  parseOptionalInt,
  requireApiUser,
} from "@/lib/api";
import { ngayChotHopLe } from "@/lib/closed-at-range";
import { chuanHoaDong, tomTat } from "@/lib/resale-products";
import { blockedWholesale } from "@/lib/wholesale";
import { fireResalePurchase } from "@/lib/purchase-capi";
import { xemToanBoDon } from "@/lib/pham-vi-don";

/**
 * Ghi 1 ĐƠN TÁI MUA cho lead đã chốt (resale up thêm sau bán). KHÔNG đè đơn gốc.
 * Body: { value: number(>0), note?: string, closedAt?: ISO }
 * - resale: chỉ lead resale_user_id là mình; ql/admin: lead trong project mình.
 * - Bắn Purchase CAPI hậu-commit (doanh thu thật).
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "resale");
    if (error) return error;

    const { id } = await params;
    const leadId = Number(id);
    if (!Number.isInteger(leadId)) return jsonError(400, "invalid_lead_id");

    const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
    if (!lead) return jsonError(404, "lead_not_found");
    // KHÁCH SỈ: sếp giữ riêng — chặn cả khi lead đang gán cho chính người gọi API.
    if (blockedWholesale(user, lead)) return jsonError(403, "forbidden");

    // Đơn tái mua chỉ cho khách ĐÃ MUA (lead đã chốt) và ĐÃ giao cho 1 resale.
    if (lead.status !== "chot" && lead.status !== "len_don") {
      return jsonError(400, "lead_not_closed");
    }
    if (lead.resaleUserId == null) {
      return jsonError(400, "lead_not_assigned_resale");
    }
    // resale chỉ ghi cho lead mình chăm; ql/admin phải thuộc project của lead.
    // 28/09/2026: đơn tái mua ghi nhận cho người chăm (resale_user_id) — không phải admin
    // thì chỉ chính người đó ghi (QL ghi hộ = sinh doanh thu cho người khác, rồi xem được).
    if (!xemToanBoDon(user) && lead.resaleUserId !== user.id) {
      return jsonError(403, "not_your_lead");
    }
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(lead.projectId)) {
        return jsonError(403, "not_member_of_project");
      }
    }

    const body = await req.json().catch(() => null);
    const value = parseOptionalInt(body?.value);
    // giá trị đơn up BẮT BUỘC > 0 (không cho 0₫/bỏ trống)
    if (value === "invalid" || value === null) return jsonError(400, "invalid_value");
    if (value <= 0) return jsonError(400, "invalid_value");
    const closedAt = parseDateField(body?.closedAt);
    if (closedAt === "invalid") return jsonError(400, "invalid_closedAt");
    // Kẹp ngày chốt trong [hôm nay − 60 ngày, HẾT hôm nay]. Báo cáo thưởng resale
    // (/reports/resale) group ĐÚNG theo closed_at, nên client gửi ngày tự do =
    // dồn/đẩy đơn sang kỳ khác để ăn thưởng. Cần ghi đơn cũ hơn → nhờ admin.
    //
    // 11/08/2026 — SỬA LỖI CHẶN NHẦM CẢ BUỔI SÁNG. Trần cũ là `Date.now()`, trong khi
    // giao diện gửi ngày chốt kèm giờ 12:00 TRƯA giờ VN (`${date}T12:00:00+07:00`).
    // Hệ quả: chọn đúng NGÀY HÔM NAY mà bấm trước 12h trưa thì mốc gửi lên luôn nằm ở
    // tương lai so với `now` → chặn. Tức là mọi đơn tái mua ghi trong buổi sáng đều
    // hỏng, mỗi ngày, và telesale chỉ thấy dòng lỗi "closedAt_out_of_range" nên tưởng
    // mình nhập sai ngày. Trần đúng phải là HẾT NGÀY HÔM NAY theo giờ VN.
    if (closedAt && !ngayChotHopLe(closedAt.getTime(), Date.now())) {
      return jsonError(400, "closedAt_out_of_range");
    }
    const noteRaw: unknown = body?.note;
    const note =
      typeof noteRaw === "string" && noteRaw.trim() ? noteRaw.trim() : null;
    // NHIỀU DÒNG SẢN PHẨM (khách mua canxi + D3 trong cùng một lần). Client cũ không
    // gửi `products` → `dongSP` = null → chạy y như trước bằng ô chữ `product`.
    const dongSP = chuanHoaDong(body?.products);
    const productRaw: unknown = dongSP ? tomTat(dongSP) : body?.product;
    const product =
      typeof productRaw === "string" && productRaw.trim()
        ? productRaw.trim()
        : null;
    // Chống nhân đôi: client gửi 1 khóa duy nhất/lần bấm. Double-click / retry mạng /
    // React double-fire → cùng khóa → INSERT onConflictDoNothing chỉ tạo 1 bản ghi,
    // KHÔNG bắn Purchase CAPI + KHÔNG ghi activity lần 2. Thiếu khóa (client cũ) = như trước.
    const keyRaw: unknown = body?.idempotencyKey;
    const idempotencyKey =
      typeof keyRaw === "string" && keyRaw.trim()
        ? keyRaw.trim().slice(0, 100)
        : null;

    const now = new Date();
    let orderId = 0;
    let deduped = false;
    await db.transaction(async (tx) => {
      // onConflictDoNothing theo unique index partial (idempotency_key ≠ null): trùng
      // khóa → 0 dòng trả về (DB khóa hàng chờ transaction thắng commit → atomic, không đua).
      const inserted = await tx
        .insert(resaleOrders)
        .values({
          leadId: lead.id,
          projectId: lead.projectId,
          resaleUserId: lead.resaleUserId!,
          value,
          product,
          // Chi tiết từng dòng (kèm giá riêng) — báo cáo sản phẩm chia doanh thu theo
          // các dòng này. Đơn cũ / client cũ không có thì quay về gom trọn giá trị đơn
          // vào một tên duy nhất ở cột `product`.
          products: dongSP,
          note,
          closedAt: closedAt ?? now,
          idempotencyKey,
          createdBy: user.id,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: resaleOrders.id });
      if (inserted.length === 0) {
        // Trùng khóa = đơn đã tạo ở request trước (transaction thắng đã commit) → chỉ
        // lấy lại id đơn cũ để trả client, TUYỆT ĐỐI không tạo activity/CAPI lần 2.
        deduped = true;
        if (idempotencyKey) {
          const existing = await tx.query.resaleOrders.findFirst({
            where: eq(resaleOrders.idempotencyKey, idempotencyKey),
            columns: { id: true },
          });
          orderId = existing?.id ?? 0;
        }
        return;
      }
      orderId = inserted[0].id;
      await tx.insert(leadActivities).values({
        leadId: lead.id,
        userId: user.id,
        type: "tai_mua",
        content: `Ghi đơn tái mua ${value.toLocaleString("vi-VN")}₫${note ? ` · ${note}` : ""}`,
      });
    });

    if (deduped) {
      // Không bắn CAPI — đơn đã xử lý ở request trước.
      return NextResponse.json({ ok: true, orderId, deduped: true });
    }

    // Bắn Purchase CAPI (đơn tái mua = doanh thu thật) — hậu-commit, không chặn UI.
    after(async () => {
      try {
        await fireResalePurchase(orderId);
      } catch (err) {
        console.error("[resale-order] fireResalePurchase lỗi:", err);
      }
    });

    return NextResponse.json({ ok: true, orderId });
  } catch (e) {
    console.error("resale-order create error:", e);
    return jsonError(500, "internal_error");
  }
}
