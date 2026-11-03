import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, users } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { blockedWholesale } from "@/lib/wholesale";
import { isResaleEligible } from "@/lib/resale-gate";
import {
  MAX_ASSIGN_BATCH,
  exceedsAssignBatch,
  normalizeLeadIds,
} from "@/lib/resale-queue";

/**
 * Khoá tuần tự hoá MỌI lệnh chia resale (advisory lock cấp giao dịch). 2 QL bấm "Chia"
 * cùng lúc trên 2 máy sẽ xếp hàng thay vì đọc-rồi-ghi đè lẫn nhau; kết hợp với
 * `onlyUnassigned` bên dưới thì người bấm sau nhận số "bỏ qua" đúng thực tế.
 * Khác id với khoá import Nhanh (732001) để 2 việc không chặn nhau.
 */
const ASSIGN_RESALE_LOCK = 732002;

/**
 * QL/Admin gán lead đã chốt (hàng chờ resale) cho 1 nhân viên resale.
 * Body: { leadIds: number[], resaleUserId: number, onlyUnassigned?: boolean }
 *
 * `onlyUnassigned` (màn hàng chờ dùng): CHỈ ghi lead còn trống người chăm — trang đang
 * mở có thể đã cũ vài phút, không có cờ này thì QL B cướp mất khách QL A vừa chia mà
 * không ai biết. Luồng ĐẢO SỐ (mục 17) KHÔNG gửi cờ vì nó cố ý ghi đè.
 */
export async function POST(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql");
    if (error) return error;

    const body = await req.json().catch(() => null);
    const resaleUserId: unknown = body?.resaleUserId;
    const onlyUnassigned = body?.onlyUnassigned === true;
    /**
     * MỞ TAY GIAO CSKH cho lead CHƯA chốt/chưa giao (07/09/2026 — chị QL yêu cầu).
     *
     * Vì sao trước đây chặn: "chăm sóc sau bán" chỉ có nghĩa khi khách ĐÃ nhận hàng.
     * Vì sao phải mở: có khách đã mua từ trước khi dùng CRM, hoặc chính CSKH là người
     * đang giữ mối — QL biết rõ nhưng hệ thống không có cửa nào để giao, kể cả ô "Chia
     * cho…" (ô đó chỉ liệt kê người có vai trò SALE trong job, CSKH không hiện ra).
     * Số bị kẹt, không ai chăm.
     *
     * Chỉ QL/Admin bấm được (endpoint này vốn đã chặn vai trò), và mỗi lần mở tay đều
     * ghi rõ trong nhật ký lead để sau này truy được ai mở, mở cho số nào.
     */
    const moKhoaChuaChot = body?.moKhoaChuaChot === true;
    const leadIds = normalizeLeadIds(body?.leadIds);
    if (!leadIds || !Number.isInteger(resaleUserId)) {
      return jsonError(400, "leadIds_and_resaleUserId_required");
    }
    if (exceedsAssignBatch(leadIds)) {
      return jsonError(
        400,
        "too_many_leads",
        `Mỗi lần chia tối đa ${MAX_ASSIGN_BATCH} khách — hãy chia thành nhiều đợt.`,
      );
    }

    const resaleUser = await db.query.users.findFirst({
      where: eq(users.id, resaleUserId as number),
    });
    // KIÊM NHIỆM: 1 tài khoản làm nhiều việc (vd telesale kiêm resale) → nhận cả sale/ql,
    // không chỉ 'resale'. VẪN chặn admin (tài khoản quản trị không ôm data chăm sóc).
    // + cskh (03/11/2026): CSKH page nhận chia số chăm sóc (chủ chia khách cho Thủy Tiên).
    const CARE_ROLES = ["resale", "sale", "ql", "cskh"] as const;
    if (
      !resaleUser ||
      !(CARE_ROLES as readonly string[]).includes(resaleUser.role) ||
      !resaleUser.active
    ) {
      return jsonError(400, "resale_user_invalid_or_inactive");
    }

    const targetLeads = await db.query.leads.findMany({
      where: inArray(leads.id, leadIds),
    });
    if (targetLeads.length !== leadIds.length) {
      return jsonError(400, "some_leads_not_found");
    }

    // KHÁCH SỈ: sếp giữ riêng — không cho chia/thu hồi hàng loạt kéo lead khách sỉ ra
    // cho telesale. Chặn cả mẻ để người thao tác biết mình vừa chạm phải, thay vì lặng
    // lẽ bỏ bớt vài dòng.
    if (targetLeads.some((l) => blockedWholesale(user, l))) {
      return jsonError(403, "wholesale_lead_forbidden");
    }
    // Chỉ lead đã chốt/lên đơn mới vào tay resale — trừ khi QL cố ý mở tay.
    const notClosed = targetLeads.filter(
      (l) => l.status !== "chot" && l.status !== "len_don",
    );
    if (notClosed.length > 0 && !moKhoaChuaChot) {
      return jsonError(
        400,
        `leads_not_closed: ${notClosed.map((l) => l.id).join(",")}`,
      );
    }
    // Chỉ giao resale lead ĐÃ GIAO (delivered_at). Chặn gán lead đã chốt nhưng chưa giao.
    // NGOẠI LỆ — ĐẢO SỐ (mục 17): lead đã nằm trong tay 1 resale rồi (resale_user_id có)
    // thì cho chuyển sang resale khác dù chưa giao; nó đã trong hệ chăm sóc, chặn ở đây
    // chỉ khiến khách đang chăm dở bị kẹt không đảo được.
    const notDelivered = targetLeads.filter(
      (l) => !isResaleEligible(l) && l.resaleUserId == null,
    );
    if (notDelivered.length > 0 && !moKhoaChuaChot) {
      return jsonError(
        400,
        `leads_not_delivered: ${notDelivered.map((l) => l.id).join(",")}`,
      );
    }

    const projectIds = [...new Set(targetLeads.map((l) => l.projectId))];
    if (user.role === "ql") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!projectIds.every((pid) => memberIds.includes(pid))) {
        return jsonError(403, "not_member_of_project");
      }
    }
    const resaleProjects = await getMemberProjectIds(resaleUser.id);
    if (!projectIds.every((pid) => resaleProjects.includes(pid))) {
      return jsonError(400, "resale_user_not_member_of_project");
    }

    const now = new Date();
    let assignedIds: number[] = [];
    await db.transaction(async (tx) => {
      // Tuần tự hoá với lệnh chia khác đang chạy (2 QL bấm cùng lúc).
      await tx.execute(sql`select pg_advisory_xact_lock(${ASSIGN_RESALE_LOCK})`);
      // Điều kiện chot/len_don lặp lại trong WHERE — chặn race lead vừa bị đổi trạng thái.
      // .returning() → chỉ ghi activity + đếm cho lead thật sự được giao resale.
      const rows = await tx
        .update(leads)
        .set({
          resaleUserId: resaleUser.id,
          resaleAssignedAt: now, // mốc chia → báo cáo thưởng "lead được chia trong kỳ"
          updatedAt: now,
        })
        .where(
          and(
            inArray(leads.id, leadIds),
            // Mở tay thì KHÔNG lặp lại điều kiện trạng thái ở đây nữa, nếu không lệnh
            // ghi 0 dòng và người bấm thấy "đã chia 0" mà không hiểu vì sao.
            ...(moKhoaChuaChot
              ? []
              : [inArray(leads.status, ["chot", "len_don"])]),
            ...(onlyUnassigned ? [isNull(leads.resaleUserId)] : []),
          ),
        )
        .returning({ id: leads.id });
      assignedIds = rows.map((r) => r.id);
      if (assignedIds.length > 0) {
        const chuaChot = new Set(notClosed.map((l) => l.id));
        await tx.insert(leadActivities).values(
          assignedIds.map((id) => ({
            leadId: id,
            userId: user.id,
            type: "giao_resale" as const,
            content:
              `Giao resale cho ${resaleUser.displayName} (${resaleUser.username})` +
              (chuaChot.has(id) ? " — MỞ TAY: lead chưa chốt/chưa giao" : ""),
          })),
        );
      }
    });

    // `skipped` = lead trong lệnh nhưng KHÔNG ghi được (người khác vừa chia mất, hoặc
    // trạng thái vừa đổi). Phải trả ra để UI nói thật, không báo "đã chia N" trơn.
    return NextResponse.json({
      ok: true,
      assigned: assignedIds.length,
      skipped: leadIds.length - assignedIds.length,
    });
  } catch (e) {
    console.error("assign-resale error:", e);
    return jsonError(500, "internal_error");
  }
}
