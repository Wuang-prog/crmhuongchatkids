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

export async function lichSuPhat(projectId: number, opts: { userId?: number; limit?: number; thang?: string } = {}): Promise<DongPhat[]> {
  const ky = opts.thang ? kyThang(opts.thang) : null;
  const r = await db.execute<{ id: number; user_id: number; ten: string; diem: number; loai: string | null; ly_do: string; nguoi: string; luc: string }>(sql`
    select d.id, d.user_id, u.display_name as ten, d.diem, d.loai, d.ly_do, g.display_name as nguoi, d.created_at as luc
    from diem_phat d
    join users u on u.id = d.user_id
    join users g on g.id = d.created_by
    where d.project_id = ${projectId} ${opts.userId ? sql`and d.user_id = ${opts.userId}` : sql``}
      ${ky ? sql`and d.created_at >= ${ky.from} and d.created_at < ${ky.to}` : sql``}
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

// ────────────────────────────────────────────────────────────────────────────
// TỔNG KẾT THƯỞNG / PHẠT THEO THÁNG (02/11/2026 — chủ: "bộ lọc theo tháng để xem được số điểm đã
// thưởng (phạt), chi tiết số liệu từng người"). Dùng chung tab Thưởng + tab Phạt.
// ────────────────────────────────────────────────────────────────────────────

export type KhoanDiem = {
  kieu: "thuong" | "phat";
  id: number;
  userId: number;
  ten: string;
  diem: number;
  lyDo: string;
  /** Nhóm lỗi (phạt) hoặc tên nhiệm vụ (thưởng). */
  nhom: string | null;
  nguoi: string;
  luc: string;
};

export type TongNguoiThang = { thuong: number; soThuong: number; phat: number; soPhat: number };

/** "YYYY-MM" hợp lệ không quá tháng hiện tại → giữ; sai → tháng hiện tại (giờ VN). */
export function thangHopLe(v: string | undefined, thangNay: string): string {
  return v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) && v <= thangNay ? v : thangNay;
}

export function kyThang(thang: string): { from: Date; to: Date } {
  const [y, m] = thang.split("-").map(Number);
  const from = new Date(`${thang}-01T00:00:00+07:00`);
  const sau = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from, to: new Date(`${sau}-01T00:00:00+07:00`) };
}

/** Mọi khoản thưởng + phạt của tháng (giờ VN), mới nhất trước; `userId` = chỉ của một người. */
export async function tongKetThang(
  projectId: number,
  thang: string,
  userId?: number,
): Promise<{ theoNguoi: Map<number, TongNguoiThang>; khoan: KhoanDiem[] }> {
  const { from, to } = kyThang(thang);
  const cuaAi = userId ? sql`and d.user_id = ${userId}` : sql``;
  const r = await db.execute<{ kieu: "thuong" | "phat"; id: number; user_id: number; ten: string; diem: number; ly_do: string; nhom: string | null; nguoi: string; luc: string }>(sql`
    select 'thuong' as kieu, d.id, d.user_id, u.display_name as ten, d.diem, d.ly_do, nv.ten as nhom, g.display_name as nguoi, d.created_at as luc
    from diem_thuong d join users u on u.id = d.user_id join users g on g.id = d.created_by
    left join nhiem_vu_thuong nv on nv.id = d.nhiem_vu_id
    where d.project_id = ${projectId} and d.created_at >= ${from} and d.created_at < ${to} ${cuaAi}
    union all
    select 'phat', d.id, d.user_id, u.display_name, d.diem, d.ly_do, d.loai, g.display_name, d.created_at
    from diem_phat d join users u on u.id = d.user_id join users g on g.id = d.created_by
    where d.project_id = ${projectId} and d.created_at >= ${from} and d.created_at < ${to} ${cuaAi}
    order by luc desc`);
  const khoan: KhoanDiem[] = r.rows.map((x) => ({
    kieu: x.kieu,
    id: Number(x.id),
    userId: Number(x.user_id),
    ten: x.ten,
    diem: Number(x.diem),
    lyDo: x.ly_do,
    nhom: x.nhom,
    nguoi: x.nguoi,
    luc: new Date(x.luc).toISOString(),
  }));
  const theoNguoi = new Map<number, TongNguoiThang>();
  for (const k of khoan) {
    const t = theoNguoi.get(k.userId) ?? { thuong: 0, soThuong: 0, phat: 0, soPhat: 0 };
    if (k.kieu === "thuong") {
      t.thuong += k.diem;
      t.soThuong++;
    } else {
      t.phat += k.diem;
      t.soPhat++;
    }
    theoNguoi.set(k.userId, t);
  }
  return { theoNguoi, khoan };
}
