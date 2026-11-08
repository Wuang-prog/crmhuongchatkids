import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

// ════════════════════════════════════════════════════════════════════════════
// KHO LOẠI (08/11/2026 — chủ: "lọc những số không nhu cầu nữa và cho data đó vào kho loại").
// Nhân viên bấm "Chuyển kho loại" + lý do ở hồ sơ khách (lead/[id]/kho-loai-actions.ts). Khách kho
// loại biến khỏi việc cần gọi, hàng chờ, chăm sóc, chiến dịch (lib/khach-an.ts); tra SĐT vẫn ra.
// TỰ RA khỏi kho khi khách liên hệ lại: nhắn page SAU lúc chuyển kho (hàm dưới), đặt web / để lại số
// landing (lib/mot-sdt.ts `noiVaoHoSo`), có đơn Nhanh mới (lib/don-nhanh-moi.ts).
// ════════════════════════════════════════════════════════════════════════════

/** Ra khỏi kho loại nếu khách liên hệ (lúc `luc`) SAU khi bị chuyển vào kho. Trả true nếu có ra. */
export async function raKhoLoaiNeuCo(leadId: number, luc: Date | null | undefined, vi: string): Promise<boolean> {
  if (!leadId || !luc) return false;
  const r = await db.execute<{ id: number }>(sql`
    with ra as (
      update leads set kho_loai_luc = null, kho_loai_ly_do = null, kho_loai_boi = null, updated_at = now()
      where id = ${leadId} and kho_loai_luc is not null and kho_loai_luc < ${luc}
      returning id
    )
    insert into lead_activities (lead_id, user_id, type, content)
    select id, null, 'note', ${`Tự ra khỏi kho loại — ${vi}.`} from ra
    returning lead_id as id`);
  return r.rows.length > 0;
}
