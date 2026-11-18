import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { soLieuTheoTaiKhoan } from "@/lib/thuong-db";
import { kyCuaThang } from "@/lib/luong-thuan";
import { thangVnCua } from "@/lib/muc-tieu";
import { canTinhLai, coChucDanh, thangTruoc, xepChucDanh, type MaChucDanh } from "@/lib/chuc-danh-thuan";

// ════════════════════════════════════════════════════════════════════════════
// CHỨC DANH ĐỘI BÁN — phần CSDL (18/11/2026). Luật ở chuc-danh-thuan.ts.
// Doanh thu tháng trước của TÀI KHOẢN = soLieuTheoTaiKhoan (cùng số tab Sale & CSKH / Thưởng / Lương: đơn lên trong tháng,
// trừ huỷ / hoàn), CỘNG MỌI JOB (một người làm nhiều job vẫn là một chức danh). Lưu bảng chuc_danh_thang để cả tháng
// giữ một chức danh; 5 ngày đầu tháng tính lại tối đa 6 giờ/lần (đơn hoàn về muộn của tháng trước).
// ════════════════════════════════════════════════════════════════════════════

/** Vai trò có chức danh (chủ: Sale / Resale / CSKH — gồm cả Sale page). */
export const VAI_TRO_CHUC_DANH = ["sale", "resale", "cskh", "sale_page"] as const;

export type ChucDanhNguoi = { ma: MaChucDanh; doanhThu: number };

const dangTinh = new Map<string, Promise<void>>();
const daKiemLuc = new Map<string, number>();

async function tinhLai(thang: string): Promise<void> {
  const ky = kyCuaThang(thangTruoc(thang))!;
  const [nguoi, jobs] = await Promise.all([
    db.execute<{ id: number }>(sql`select id from users where role::text in ('sale', 'resale', 'cskh', 'sale_page')`),
    db.execute<{ id: number }>(sql`select id from projects order by id`),
  ]);
  const tong = new Map<number, number>();
  // Lần lượt từng job: mỗi lượt đã là vài truy vấn nặng, chạy song song dễ dồn máy chủ (crm.service MemoryMax 1G).
  for (const j of jobs.rows) {
    const so = await soLieuTheoTaiKhoan(Number(j.id), ky.from, ky.to, { role: "admin" });
    for (const [uid, x] of so) tong.set(uid, (tong.get(uid) ?? 0) + (x.doanhThu ?? 0));
  }
  const ds = nguoi.rows.map((u) => {
    const dt = Math.round(tong.get(Number(u.id)) ?? 0);
    return { userId: Number(u.id), dt, ma: xepChucDanh(dt) };
  });
  if (ds.length === 0) return;
  await db.execute(sql`
    insert into chuc_danh_thang (thang, user_id, ma, doanh_thu, tinh_luc)
    values ${sql.join(
      ds.map((d) => sql`(${thang}, ${d.userId}, ${d.ma}, ${d.dt}, now())`),
      sql`, `,
    )}
    on conflict (thang, user_id) do update set ma = excluded.ma, doanh_thu = excluded.doanh_thu, tinh_luc = excluded.tinh_luc`);
}

/** Bảo đảm chức danh tháng đã tính (và tính lại nếu còn trong 5 ngày đầu, quá 6 giờ). Một tiến trình chỉ tính 1 lượt/lúc. */
export async function damBaoChucDanh(thang = thangVnCua()): Promise<void> {
  if (!coChucDanh(thang)) return;
  // Layout gọi mỗi lần mở trang: chỉ thật sự kiểm CSDL 10 phút/lần mỗi tiến trình.
  const kiem = daKiemLuc.get(thang);
  if (kiem && Date.now() - kiem < 10 * 60_000 && !dangTinh.has(thang)) return;
  daKiemLuc.set(thang, Date.now());
  const r =await db.execute<{ luc: Date | string | null }>(sql`select min(tinh_luc) as luc from chuc_danh_thang where thang = ${thang}`);
  const luc = r.rows[0]?.luc ? new Date(r.rows[0].luc) : null;
  const ngay = Number(new Date(Date.now() + 7 * 3_600_000).toISOString().slice(8, 10));
  if (!canTinhLai(ngay, luc, Date.now())) return;
  let p = dangTinh.get(thang);
  if (!p) {
    p = tinhLai(thang).finally(() => dangTinh.delete(thang));
    dangTinh.set(thang, p);
  }
  // Đã có số cũ → không bắt người dùng chờ tính lại; chưa có gì → chờ.
  if (luc) p.catch((e) => console.error("[chuc-danh] tính lại", e));
  else await p;
}

/** Chức danh tháng hiện tại của các tài khoản (chỉ người có dòng trong bảng). */
export async function docChucDanh(userIds?: number[], thang = thangVnCua()): Promise<Map<number, ChucDanhNguoi>> {
  const ra = new Map<number, ChucDanhNguoi>();
  if (!coChucDanh(thang) || (userIds && userIds.length === 0)) return ra;
  try {
    await damBaoChucDanh(thang);
  } catch (e) {
    console.error("[chuc-danh] tính", e);
  }
  const r = await db.execute<{ user_id: number; ma: string; doanh_thu: string | number }>(sql`
    select user_id, ma, doanh_thu from chuc_danh_thang
    where thang = ${thang}
      ${userIds ? sql`and user_id in (${sql.join(userIds.map((id) => sql`${id}`), sql`, `)})` : sql``}`);
  for (const x of r.rows) ra.set(Number(x.user_id), { ma: x.ma as MaChucDanh, doanhThu: Number(x.doanh_thu) });
  return ra;
}

/**
 * Cho layout (mọi trang): CHỈ đọc bảng, không bắt chờ tính — chưa có số thì khởi động tính nền và trả null.
 * Vai trò không có chức danh → null ngay, không truy vấn.
 */
export async function chucDanhCuaToi(user: { id: number; role: string }): Promise<ChucDanhNguoi | null> {
  if (!(VAI_TRO_CHUC_DANH as readonly string[]).includes(user.role)) return null;
  const thang = thangVnCua();
  if (!coChucDanh(thang)) return null;
  const r = await db.execute<{ ma: string; doanh_thu: string | number }>(sql`
    select ma, doanh_thu from chuc_danh_thang where thang = ${thang} and user_id = ${user.id}`);
  damBaoChucDanh(thang).catch((e) => console.error("[chuc-danh] tính nền", e));
  const x = r.rows[0];
  return x ? { ma: x.ma as MaChucDanh, doanhThu: Number(x.doanh_thu) } : null;
}
