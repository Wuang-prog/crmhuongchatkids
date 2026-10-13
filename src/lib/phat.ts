import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

// ════════════════════════════════════════════════════════════════════════════
// PHẠT (14/10/2026, migration 0082 — chủ: "tab Phạt … trừ điểm nhân sự nếu làm công việc không
// tốt. Có phần ghi lý do"). Cùng đơn vị điểm Thưởng (1 điểm = 1.000₫): điểm còn lại = thưởng − phạt.
// Admin ghi / xoá (app/(app)/phat/actions.ts); QL xem cả đội; nhân viên xem của mình.
// ════════════════════════════════════════════════════════════════════════════

/** Nhóm lỗi hay gặp — chọn nhanh, vẫn phải ghi lý do cụ thể. */
export const LOAI_LOI = [
  "Không chăm khách đúng hạn",
  "Bỏ lỡ / trả lời chậm tin nhắn khách",
  "Lên đơn sai (giá, sản phẩm, địa chỉ)",
  "Không cập nhật CRM / ghi chú",
  "Thái độ với khách",
  "Đi muộn / nghỉ không báo",
  "Khác",
] as const;

export type DiemNguoi = { thuongThang: number; phatThang: number; thuongTong: number; phatTong: number };

/** Thưởng + phạt theo người (tháng này + tổng) — một truy vấn mỗi bảng. */
export async function diemThuongPhat(projectId: number, dauThang: Date): Promise<Map<number, DiemNguoi>> {
  const [t, p] = await Promise.all([
    db.execute<{ user_id: number; tong: string; thang: string }>(sql`
      select user_id, sum(diem)::bigint as tong, coalesce(sum(diem) filter (where created_at >= ${dauThang}), 0)::bigint as thang
      from diem_thuong where project_id = ${projectId} group by user_id`),
    db.execute<{ user_id: number; tong: string; thang: string }>(sql`
      select user_id, sum(diem)::bigint as tong, coalesce(sum(diem) filter (where created_at >= ${dauThang}), 0)::bigint as thang
      from diem_phat where project_id = ${projectId} group by user_id`),
  ]);
  const m = new Map<number, DiemNguoi>();
  const lay = (id: number) => m.get(id) ?? { thuongThang: 0, phatThang: 0, thuongTong: 0, phatTong: 0 };
  for (const x of t.rows) m.set(Number(x.user_id), { ...lay(Number(x.user_id)), thuongThang: Number(x.thang), thuongTong: Number(x.tong) });
  for (const x of p.rows) m.set(Number(x.user_id), { ...lay(Number(x.user_id)), phatThang: Number(x.thang), phatTong: Number(x.tong) });
  return m;
}

export type DongPhat = {
  id: number;
  userId: number;
  ten: string;
  diem: number;
  loai: string | null;
  lyDo: string;
  nguoiPhat: string;
  luc: string;
};

export async function lichSuPhat(projectId: number, opts: { userId?: number; limit?: number } = {}): Promise<DongPhat[]> {
  const r = await db.execute<{ id: number; user_id: number; ten: string; diem: number; loai: string | null; ly_do: string; nguoi: string; luc: string }>(sql`
    select d.id, d.user_id, u.display_name as ten, d.diem, d.loai, d.ly_do, g.display_name as nguoi, d.created_at as luc
    from diem_phat d
    join users u on u.id = d.user_id
    join users g on g.id = d.created_by
    where d.project_id = ${projectId} ${opts.userId ? sql`and d.user_id = ${opts.userId}` : sql``}
    order by d.created_at desc
    limit ${opts.limit ?? 100}`);
  return r.rows.map((x) => ({
    id: Number(x.id),
    userId: Number(x.user_id),
    ten: x.ten,
    diem: Number(x.diem),
    loai: x.loai,
    lyDo: x.ly_do,
    nguoiPhat: x.nguoi,
    luc: new Date(x.luc).toISOString(),
  }));
}
