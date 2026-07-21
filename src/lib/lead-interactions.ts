import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities } from "@/db/schema";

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
};

const EMPTY: LeadInteraction = { lastType: null, lastAt: null, lastNote: null };

/**
 * Lấy dấu hiệu tương tác gần nhất cho 1 lô lead (dùng cho card danh sách/kanban/my):
 * - hoạt động "làm việc" gần nhất (goi/note/đổi trạng thái/chăm sóc/lên đơn/tái mua)
 * - note mới nhất
 * 2 truy vấn DISTINCT ON — mỗi lead 1 dòng, không kéo cả nghìn activity về.
 */
export async function getLeadInteractions(
  leadIds: number[],
): Promise<Map<number, LeadInteraction>> {
  const map = new Map<number, LeadInteraction>();
  if (leadIds.length === 0) return map;

  const [work, notes] = await Promise.all([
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
        content: leadActivities.content,
      })
      .from(leadActivities)
      .where(
        and(
          inArray(leadActivities.leadId, leadIds),
          eq(leadActivities.type, "note"),
          // Card chỉ hiện note do NGƯỜI ghi (userId != null); log hệ thống (CAPI/Nhanh,
          // userId = null) KHÔNG lọt ra card — vẫn xem được đầy đủ ở Nhật ký của lead.
          isNotNull(leadActivities.userId),
        ),
      )
      .orderBy(leadActivities.leadId, desc(leadActivities.createdAt)),
  ]);

  for (const w of work) {
    map.set(w.leadId, {
      ...EMPTY,
      lastType: w.type as WorkActivityType,
      lastAt: w.createdAt.toISOString(),
    });
  }
  for (const n of notes) {
    const e = map.get(n.leadId) ?? { ...EMPTY };
    map.set(n.leadId, { ...e, lastNote: n.content });
  }
  return map;
}
