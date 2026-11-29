import { NextRequest, NextResponse, after } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, leadStatus } from "@/db/schema";
import {
  getMemberProjectIds,
  jsonError,
  MIN_MONEY_VND,
  parseDateField,
  parseOptionalInt,
  requireApiUser,
} from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { blockedWholesale } from "@/lib/wholesale";
import { firePurchaseForLead } from "@/lib/purchase-capi";
import { xemToanBoDon } from "@/lib/pham-vi-don";

// Purchase CAPI chạy trong after() với retry 1s+3s+9s + 4 lần fetch (8s/lần). 04/08:
// chạy self-host (systemd trên VPS) — `next start` BỎ QUA maxDuration (chỉ có ý nghĩa
// trên serverless), after() cứ chạy đến khi xong. Giữ dòng khai báo để nếu có ngày quay
// lại serverless thì hàm không bị cắt giữa chừng → Meta đã nhận event mà CRM chưa kịp
// set cờ capi_purchase_sent (hoặc chưa gửi được lần nào) → doanh thu không về Meta.
export const maxDuration = 60;

const SETTABLE = leadStatus.enumValues.filter((s) => s !== "cho_chia");

/**
 * Đổi trạng thái lead. Body: { status, henLaiAt?, realValue?, note? }
 * - telesale: chỉ lead assigned_to mình
 * - ql: lead thuộc project mình là member; admin: mọi lead
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    // 29/11/2026: CSKH + Sale page nhận số chia ở hàng chờ → đổi trạng thái số CỦA MÌNH (kiểm bên dưới).
    const { user, error } = await requireApiUser("admin", "ql", "sale", "resale", "sale_page", "cskh");
    if (error) return error;

    const { id } = await params;
    const leadId = Number(id);
    if (!Number.isInteger(leadId)) return jsonError(400, "invalid_lead_id");

    const lead = await db.query.leads.findFirst({
      where: eq(leads.id, leadId),
    });
    if (!lead) return jsonError(404, "lead_not_found");
    // KHÁCH SỈ: sếp giữ riêng — chặn cả khi lead đang gán cho chính người gọi API.
    if (blockedWholesale(user, lead)) return jsonError(403, "forbidden");

    // sale/resale chỉ đổi trạng thái lead của mình (assigned_to hoặc resale_user_id).
    // 13/08/2026 — trước đây chỉ chặn `sale`, nên role `resale` đổi được trạng thái
    // MỌI lead trong job, kể cả lead của sale khác. Siết lại cho khớp các route
    // call/star/resale.
    if (
      user.role === "sale" &&
      lead.assignedTo !== user.id &&
      lead.resaleUserId !== user.id
    ) {
      return jsonError(403, "not_your_lead");
    }
    // resale / Sale page / CSKH page (29/11/2026): CHỈ số được CHIA GỌI cho mình (assigned_to)
    // — khách giao chăm (resale_user_id) vẫn không đổi trạng thái như luật cũ của resale.
    if (user.role !== "admin" && user.role !== "ql" && user.role !== "sale" && lead.assignedTo !== user.id) {
      return jsonError(403, "not_your_lead");
    }
    // Bị gỡ khỏi project = mất quyền thao tác lead project đó ngay (kể cả lead đang gán cho mình)
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(lead.projectId)) {
        return jsonError(403, "not_member_of_project");
      }
    }

    const body = await req.json().catch(() => null);
    const status: unknown = body?.status;
    if (
      typeof status !== "string" ||
      !(SETTABLE as string[]).includes(status)
    ) {
      return jsonError(400, "invalid_status");
    }

    // 'len_don' là trạng thái do HỆ THỐNG set khi đơn Nhanh tạo THÀNH CÔNG
    // (ship-actions.ts). Cho bấm tay thì lead hiện "đã lên đơn" mà KHÔNG có vận đơn/COD
    // nào → đối soát thủng, doanh thu ghi nhận mà hàng không đi. Giữ nguyên (len_don →
    // len_don, để còn sửa ghi chú/giá trị) thì vẫn cho.
    if (status === "len_don" && lead.status !== "len_don") {
      return jsonError(400, "len_don_requires_order");
    }

    const henLaiAt = parseDateField(body?.henLaiAt);
    if (henLaiAt === "invalid") return jsonError(400, "invalid_henLaiAt");

    // "" / null → xóa (null), không bao giờ thành 0 ₫; số không nguyên/quá lớn → 400
    let realValue: number | null | undefined = undefined;
    // 28/09/2026 (lib/pham-vi-don.ts): giá trị chốt là doanh số của người gọi (assigned_to).
    // Không phải admin thì chỉ chính người đó ghi — QL không ghi/sửa tiền khách người khác.
    if (
      body?.realValue !== undefined &&
      !xemToanBoDon(user) &&
      lead.assignedTo !== user.id
    ) {
      return jsonError(403, "not_your_lead", "Chỉ người đang gọi khách này (hoặc admin) mới ghi được giá trị đơn.");
    }
    if (body?.realValue !== undefined) {
      const parsed = parseOptionalInt(body.realValue);
      if (parsed === "invalid") return jsonError(400, "invalid_realValue");
      realValue = parsed;
      // SÀN GIÁ TRỊ ĐƠN — đối xứng với trần MAX_MONEY_VND. Gõ thiếu số 0 ("550" thay vì
      // "550000") lọt vào đây là hỏng CẢ báo cáo lẫn tín hiệu Meta (Purchase 780₫ đã
      // từng bắn thật, event_id cố định nên không rút lại được). Chặn tại cửa.
      if (realValue !== null && realValue < MIN_MONEY_VND) {
        return jsonError(
          400,
          "real_value_below_floor",
          `Giá trị đơn quá nhỏ (${formatMoney(realValue)}), kiểm tra lại (thiếu số 0?). Tối thiểu ${formatMoney(MIN_MONEY_VND)}.`,
        );
      }
    }

    const note: unknown = body?.note;
    // B2: sale sửa tên/địa chỉ lúc chốt (khách đổi địa chỉ giao khi gọi).
    const nameIn =
      typeof body?.name === "string" && body.name.trim() ? body.name.trim() : undefined;
    const addressIn =
      typeof body?.address === "string" ? body.address.trim() : undefined;
    const now = new Date();

    /**
     * ── "HẸN LẠI" BẮT BUỘC CÓ MỐC HẸN ───────────────────────────────────────────────
     * Audit 04/08/2026 (dữ liệu thật): 13/13 lead `hen_lai` có `hen_lai_at = NULL`.
     * `orderNeedCall` chỉ nhận `hen_lai` KÈM mốc đã tới giờ → 13 khách này tàng hình
     * khỏi tab "Cần gọi", khỏi badge sidebar, khỏi card "Hẹn gọi tới hạn" và khỏi bộ
     * lọc "Quá hẹn". Lead hẹn lại mà không có mốc = lead bị bỏ rơi VĨNH VIỄN, không có
     * màn hình nào trong CRM đưa nó trở lại. Chặn từ cửa API để lỗi không tái sinh.
     */
    const GRACE_MS = 60_000; // dung sai lệch đồng hồ client/server
    let henLaiFinal: Date | null | undefined = henLaiAt;
    if (status === "hen_lai") {
      const eff = henLaiAt !== undefined ? henLaiAt : lead.henLaiAt;
      if (!eff) {
        return jsonError(
          400,
          "hen_lai_requires_time",
          "Chọn 'Hẹn lại' thì phải có giờ hẹn gọi lại — không có mốc hẹn thì lead biến mất khỏi hàng cần gọi.",
        );
      }
      // Mốc QUÁ KHỨ bị chặn, TRỪ khi lead đã ở `hen_lai` và giữ nguyên đúng mốc cũ
      // (sale chỉ ghi thêm ghi chú lên lead quá hẹn — chặn thì họ không lưu nổi).
      const giuMocCu =
        lead.status === "hen_lai" &&
        lead.henLaiAt !== null &&
        eff.getTime() === lead.henLaiAt.getTime();
      if (!giuMocCu && eff.getTime() <= now.getTime() - GRACE_MS) {
        return jsonError(
          400,
          "hen_lai_time_in_past",
          "Giờ hẹn gọi lại phải ở tương lai — chọn lại mốc hẹn.",
        );
      }
      henLaiFinal = eff;
    } else {
      // RỜI khỏi `hen_lai` → mốc hẹn vô nghĩa: XÓA, và BỎ QUA mốc mà client lỡ gửi kèm
      // (nếu không, "chốt" kèm henLaiAt lại đẻ ra mốc mồ côi mới). Mốc mồ côi — audit
      // 04/08/2026 thấy 4 lead `dang_goi` còn giữ — làm bộ lọc "Quá hẹn" và báo cáo
      // theo ngày hẹn đếm nhầm lead.
      henLaiFinal = lead.henLaiAt === null ? undefined : null;
    }

    // closed_at: set khi vào chot/len_don lần đầu; xóa khi rời nhóm chốt (sửa nhầm)
    const isClosed = status === "chot" || status === "len_don";
    const wasClosed = lead.status === "chot" || lead.status === "len_don";
    const closedAt = isClosed
      ? (lead.closedAt ?? now)
      : wasClosed
        ? null
        : lead.closedAt;

    // A.2: chốt BẮT BUỘC có giá trị thật > 0 (báo cáo & CAPI không được nhận 0₫).
    if (isClosed) {
      const eff = realValue !== undefined ? realValue : lead.realValue;
      if (eff === null || eff <= 0) {
        return jsonError(400, "real_value_required");
      }
    }
    // A.3: đổi real_value SAU khi đã bắn CAPI → Meta giữ giá cũ → cờ để badge nhắc đối chiếu.
    const capiValueChanged =
      realValue !== undefined &&
      lead.capiPurchaseSent &&
      realValue !== lead.realValue;

    // Tách role resale: KHÔNG còn tự gán resale_user_id = sale đã chốt. Lead chốt vào
    // hàng chờ resale (resale_user_id = null) để QL chia TAY cho tài khoản resale.
    // Guard status trong WHERE (atomic): nếu lead vừa bị đổi trạng thái song song (vd QL
    // thu hồi về hàng chờ ngay lúc sale bấm chốt), update KHÔNG khớp → 0 dòng → hủy cả
    // giao dịch + KHÔNG bắn CAPI. Chống lead "chot" mồ côi (assigned_to=null) + log mâu
    // thuẫn + Purchase CAPI bắn nhầm trên lead đã rời tay sale.
    let raced = false;
    await db.transaction(async (tx) => {
      const upd = await tx
        .update(leads)
        .set({
          status: status as (typeof SETTABLE)[number],
          closedAt,
          ...(henLaiFinal !== undefined && { henLaiAt: henLaiFinal }),
          ...(realValue !== undefined && { realValue }),
          ...(capiValueChanged && { capiValueChanged: true }),
          ...(nameIn && { name: nameIn }),
          ...(addressIn !== undefined && { address: addressIn || null }),
          ...(typeof note === "string" && note.trim() && { note: note.trim() }),
          updatedAt: now,
        })
        .where(and(eq(leads.id, lead.id), eq(leads.status, lead.status)))
        .returning({ id: leads.id });
      if (upd.length === 0) {
        raced = true;
        return;
      }

      await tx.insert(leadActivities).values({
        leadId: lead.id,
        userId: user.id,
        type: "doi_trang_thai",
        content: `${lead.status} → ${status}`,
      });

      // Cảnh báo nếu đổi giá trị thật SAU khi đã bắn CAPI: Meta giữ giá cũ (event_id
      // deterministic → dedup, không tự sửa được) nên báo cáo sẽ lệch Meta.
      if (capiValueChanged) {
        await tx.insert(leadActivities).values({
          leadId: lead.id,
          userId: user.id,
          type: "note",
          content: `Giá trị đơn sửa từ ${lead.realValue ?? 0} → ${realValue ?? 0}₫ sau khi đã báo lên Facebook Ads — bên Ads vẫn giữ số cũ, báo cáo CRM là số đúng.`,
        });
      }
      if (typeof note === "string" && note.trim()) {
        await tx.insert(leadActivities).values({
          leadId: lead.id,
          userId: user.id,
          type: "note",
          content: note.trim(),
        });
      }
    });

    // Lead đã bị đổi trạng thái song song → không có gì được ghi (rollback) → 409.
    if (raced) return jsonError(409, "status_changed_concurrently");

    // Purchase CAPI: bắn HẬU-COMMIT (after) khi lead LẦN ĐẦU vào trạng thái chốt
    // — không chặn response để sale thấy tức thì trên mobile. firePurchaseForLead
    // tự guard (chưa cấu hình / import cũ / đã bắn) nên gọi vô hại nếu không đủ điều kiện.
    // Bắn BÙ: lead ĐÃ ở chot/len_don từ trước, giờ mới ghi real_value mà CAPI chưa
    // từng bắn (lần chốt trước skip no_value / lỗi) → bắn lại với giá thật. Cờ đã true
    // thì KHÔNG bắn lại (event_id cố định, Meta giữ giá cũ — hành vi hiện tại, giữ nguyên).
    const backfillCapi =
      isClosed && wasClosed && realValue !== undefined && !lead.capiPurchaseSent;
    if ((isClosed && !wasClosed) || backfillCapi) {
      after(async () => {
        try {
          await firePurchaseForLead(lead.id);
        } catch (err) {
          console.error("[status] firePurchaseForLead lỗi:", err);
        }
      });
    }

    return NextResponse.json({ ok: true, leadId: lead.id, status });
  } catch (e) {
    console.error("status error:", e);
    return jsonError(500, "internal_error");
  }
}
