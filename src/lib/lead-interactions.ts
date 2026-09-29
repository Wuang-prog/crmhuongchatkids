import "server-only";
import { dichNoiDungNhatKy } from "@/lib/nhat-ky-doc";
import { and, count, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, type User } from "@/db/schema";
import { cheLichSuMua, xemToanBoDon } from "@/lib/pham-vi-don";

// Loại hoạt động tính là "đã đụng vào lead" (khác 'tao'/'chia' = mới tạo/mới giao,
// và 'thu_hoi' = bị thu hồi). Dùng để phân biệt lead CHƯA ai xử lý vs ĐÃ xử lý.
export const WORK_ACTIVITY_TYPES = [
  "goi",
  "note",
  "doi_trang_thai",
  "cham_soc",
  "len_don",
  "tai_mua",
] as const;

export type WorkActivityType = (typeof WORK_ACTIVITY_TYPES)[number];

export type LeadInteraction = {
  lastType: WorkActivityType | null; // hoạt động gần nhất (badge)
  lastAt: string | null; // ISO thời điểm hoạt động gần nhất
  lastNote: string | null; // nội dung note mới nhất (1 dòng)
  callCount: number; // TỔNG số lần đã bấm gọi khách này (activity 'goi')
};

const EMPTY: LeadInteraction = {
  lastType: null,
  lastAt: null,
  lastNote: null,
  callCount: 0,
};


/**
 * Lấy dấu hiệu tương tác gần nhất cho 1 lô lead (dùng cho card danh sách/kanban/my):
 * - hoạt động "làm việc" gần nhất (goi/note/đổi trạng thái/chăm sóc/lên đơn/tái mua)
 * - note mới nhất
 * 2 truy vấn DISTINCT ON — mỗi lead 1 dòng, không kéo cả nghìn activity về.
 */
export async function getLeadInteractions(
  leadIds: number[],
  /** Người xem (28/09/2026): ghi chú của NGƯỜI KHÁC bị che số tiền nếu người xem không
   *  phải admin — ghi chú hay có giá, COD của đơn người khác bán. */
  nguoiXem: Pick<User, "id" | "role">,
): Promise<Map<number, LeadInteraction>> {
  const map = new Map<number, LeadInteraction>();
  if (leadIds.length === 0) return map;

  const [work, notes, calls] = await Promise.all([
    db
      .selectDistinctOn([leadActivities.leadId], {
        leadId: leadActivities.leadId,
        type: leadActivities.type,
        createdAt: leadActivities.createdAt,
      })
      .from(leadActivities)
      .where(
        and(
          inArray(leadActivities.leadId, leadIds),
          inArray(leadActivities.type, [...WORK_ACTIVITY_TYPES]),
        ),
      )
      .orderBy(leadActivities.leadId, desc(leadActivities.createdAt)),
    db
      .selectDistinctOn([leadActivities.leadId], {
        leadId: leadActivities.leadId,
        type: leadActivities.type,
        content: leadActivities.content,
        userId: leadActivities.userId,
      })
      .from(leadActivities)
      .where(
        and(
          inArray(leadActivities.leadId, leadIds),
          // Gồm cả 'cham_soc': ghi chú chăm sóc của resale cũng là ghi chú tay — card
          // danh sách chăm phải thấy dòng chăm gần nhất (yêu cầu chị QL 27/07/2026).
          inArray(leadActivities.type, ["note", "cham_soc"]),
          // Card chỉ hiện note do NGƯỜI ghi (userId != null); log hệ thống (CAPI/Nhanh,
          // userId = null) KHÔNG lọt ra card — vẫn xem được đầy đủ ở Nhật ký của lead.
          isNotNull(leadActivities.userId),
        ),
      )
      .orderBy(leadActivities.leadId, desc(leadActivities.createdAt)),
    // TỔNG số lần gọi mỗi lead (đếm activity 'goi') — hiện "đã gọi X lần" trên card
    db
      .select({ leadId: leadActivities.leadId, n: count() })
      .from(leadActivities)
      .where(
        and(
          inArray(leadActivities.leadId, leadIds),
          eq(leadActivities.type, "goi"),
        ),
      )
      .groupBy(leadActivities.leadId),
  ]);

  for (const w of work) {
    map.set(w.leadId, {
      ...EMPTY,
      lastType: w.type as WorkActivityType,
      lastAt: w.createdAt.toISOString(),
    });
  }
  // Khách mình được giao chăm (29/09/2026): đọc nguyên ghi chú (có lịch sử mua).
  const toiCham = xemToanBoDon(nguoiXem)
    ? new Set<number>()
    : new Set(
        (
          await db
            .select({ id: leads.id })
            .from(leads)
            .where(and(inArray(leads.id, leadIds), eq(leads.resaleUserId, nguoiXem.id)))
        ).map((x) => x.id),
      );
  for (const n of notes) {
    const e = map.get(n.leadId) ?? { ...EMPTY };
    const noiDung =
      xemToanBoDon(nguoiXem) || n.userId === nguoiXem.id || toiCham.has(n.leadId)
        ? n.content
        : cheLichSuMua(n.content);
    map.set(n.leadId, { ...e, lastNote: dichNoiDungNhatKy(n.type, noiDung) });
  }
  for (const c of calls) {
    const e = map.get(c.leadId) ?? { ...EMPTY };
    map.set(c.leadId, { ...e, callCount: Number(c.n) });
  }
  return map;
}
