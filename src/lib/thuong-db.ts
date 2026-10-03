import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { diemThuong, nhiemVuThuong, users, type User } from "@/db/schema";
import { docNhanSuBanHang, soLieuBanHang } from "@/lib/so-lieu-ban-hang";
import { chuDon, dungTraCuu } from "@/lib/nhan-su-ban-hang";
import { donTinhDoanhThuSql, dongSpSql, maDongSql, slDongSql, tienDongSql } from "@/lib/tien-hang-don";
import { dsNhanVienBan, tongHoatDong, type NhanVienBan } from "@/lib/ho-so-sale";
import type { ApDung, ChiTieu, KyNhiemVu, SoLieuNguoi } from "@/lib/thuong";

// ════════════════════════════════════════════════════════════════════════════
// THƯỞNG — phần đọc CSDL (04/10/2026). Luật + công thức ở lib/thuong.ts (thuần, có test).
// Số doanh thu / đơn / data nhận CÙNG NGUỒN tab Sale & CSKH (soLieuBanHang, gán đơn theo
// bảng nhân sự); "khách làm việc" cùng nguồn Hồ sơ Sale (tongHoatDong).
// ════════════════════════════════════════════════════════════════════════════

export type SoLieuDayDu = SoLieuNguoi & { nhan: number };

/** Số liệu từng TÀI KHOẢN trong một khoảng — người chưa nối bảng nhân sự: doanh thu 0. */
export async function soLieuTheoTaiKhoan(
  projectId: number,
  from: Date,
  to: Date,
  user: Pick<User, "role">,
  /** Mã SP (nhanh_id) cần đếm số lượng bán — nhiệm vụ chỉ tiêu 'san_pham'. */
  sanPhamIds: number[] = [],
): Promise<Map<number, SoLieuDayDu>> {
  const ids = [...new Set(sanPhamIds.filter((x) => Number.isInteger(x) && x > 0))].map(String);
  type DongSp = { created_by: number | null; ten_nhanh: string | null; ma: string; sl: string };
  const [ds, so, hd, sp] = await Promise.all([
    docNhanSuBanHang(projectId),
    soLieuBanHang(projectId, from, to, user),
    tongHoatDong(projectId, from, to),
    // Số lượng theo mã, gom theo (người bấm CRM, tên NV Nhanh) — cùng luật gán đơn tab Sale.
    // Dòng quà giá 0 không tính: nhiệm vụ "bán N hộp" là bán, không phải tặng.
    ids.length === 0
      ? Promise.resolve({ rows: [] as DongSp[] })
      : db.execute<DongSp>(sql`
          select s.created_by,
                 case when s.created_by is null then s.raw_response->'info'->>'saleName' end as ten_nhanh,
                 ${maDongSql("p")} as ma, sum(${slDongSql("p")}) as sl
          from shipping_orders s
          cross join lateral jsonb_array_elements(${dongSpSql("s")}) p
          where ${donTinhDoanhThuSql("s", projectId, from, to, user)}
            and ${maDongSql("p")} in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})
            and ${tienDongSql("s", "p")} > 0
          group by 1, 2, 3`),
  ]);
  const theoDong = new Map<number, { doanhThu: number; soDon: number; nhan: number }>();
  for (const r of so.sale) theoDong.set(r.id, { doanhThu: r.doanhThu, soDon: r.soDon, nhan: r.messNhan });
  for (const r of so.cskh) theoDong.set(r.id, { doanhThu: r.doanhThu, soDon: r.soDon, nhan: r.nhan });
  const ra = new Map<number, SoLieuDayDu>();
  for (const d of ds) {
    if (d.userId == null) continue;
    const x = theoDong.get(d.id);
    ra.set(d.userId, { doanhThu: x?.doanhThu ?? 0, soDon: x?.soDon ?? 0, nhan: x?.nhan ?? 0, khachLam: 0 });
  }
  if (sp.rows.length > 0) {
    const tra = dungTraCuu(ds);
    const userCuaDong = new Map(ds.filter((d) => d.userId != null).map((d) => [d.id, d.userId!]));
    for (const x of sp.rows) {
      const chu = chuDon(tra, { createdBy: x.created_by, tenNhanh: x.ten_nhanh });
      const uid = chu != null ? userCuaDong.get(chu) : undefined;
      if (uid == null) continue;
      const cu = ra.get(uid) ?? { doanhThu: 0, soDon: 0, nhan: 0, khachLam: 0 };
      cu.slSp = { ...(cu.slSp ?? {}), [x.ma]: (cu.slSp?.[x.ma] ?? 0) + Number(x.sl ?? 0) };
      ra.set(uid, cu);
    }
  }
  for (const [uid, h] of hd) {
    const cu = ra.get(uid) ?? { doanhThu: 0, soDon: 0, nhan: 0, khachLam: 0 };
    cu.khachLam = h.soKhach;
    ra.set(uid, cu);
  }
  return ra;
}

/** Người nhận thưởng được: tài khoản đội bán ĐANG LÀM của job. */
export async function dsNguoiNhan(projectId: number): Promise<NhanVienBan[]> {
  return (await dsNhanVienBan(projectId)).filter((u) => u.active);
}

export type TongDiem = { tong: number; thangNay: number };

export async function diemTheoNguoi(projectId: number, dauThang: Date): Promise<Map<number, TongDiem>> {
  const r = await db.execute<{ user_id: number; tong: string; thang: string }>(sql`
    select user_id, sum(diem)::bigint as tong,
           coalesce(sum(diem) filter (where created_at >= ${dauThang}), 0)::bigint as thang
    from diem_thuong where project_id = ${projectId} group by user_id`);
  return new Map(r.rows.map((x) => [Number(x.user_id), { tong: Number(x.tong), thangNay: Number(x.thang) }]));
}

export type DongLichSu = {
  id: number;
  userId: number;
  ten: string;
  diem: number;
  lyDo: string;
  nhiemVu: string | null;
  nguoiThuong: string;
  luc: Date;
};

export async function lichSuThuong(projectId: number, opts: { userId?: number; limit?: number } = {}): Promise<DongLichSu[]> {
  const r = await db.execute<{
    id: number; user_id: number; ten: string; diem: number; ly_do: string; nv: string | null; nguoi: string; luc: string;
  }>(sql`
    select d.id, d.user_id, u.display_name as ten, d.diem, d.ly_do, nv.ten as nv, g.display_name as nguoi, d.created_at as luc
    from diem_thuong d
    join users u on u.id = d.user_id
    join users g on g.id = d.created_by
    left join nhiem_vu_thuong nv on nv.id = d.nhiem_vu_id
    where d.project_id = ${projectId} ${opts.userId ? sql`and d.user_id = ${opts.userId}` : sql``}
    order by d.created_at desc
    limit ${opts.limit ?? 50}`);
  return r.rows.map((x) => ({
    id: Number(x.id), userId: Number(x.user_id), ten: x.ten, diem: Number(x.diem), lyDo: x.ly_do,
    nhiemVu: x.nv, nguoiThuong: x.nguoi, luc: new Date(x.luc),
  }));
}

export type NhiemVu = {
  id: number;
  ten: string;
  moTa: string | null;
  diem: number;
  chiTieu: ChiTieu;
  mucTieu: number | null;
  sanPhamId: number | null;
  sanPhamTen: string | null;
  ky: KyNhiemVu;
  tuNgay: string | null;
  denNgay: string | null;
  apDung: ApDung;
  userIds: number[];
  dangChay: boolean;
};

export async function dsNhiemVu(projectId: number, chiDangChay: boolean): Promise<NhiemVu[]> {
  const rows = await db
    .select()
    .from(nhiemVuThuong)
    .where(chiDangChay ? and(eq(nhiemVuThuong.projectId, projectId), eq(nhiemVuThuong.dangChay, true)) : eq(nhiemVuThuong.projectId, projectId))
    .orderBy(desc(nhiemVuThuong.dangChay), desc(nhiemVuThuong.createdAt));
  return rows.map((n) => ({
    id: n.id, ten: n.ten, moTa: n.moTa, diem: n.diem, chiTieu: n.chiTieu, mucTieu: n.mucTieu,
    sanPhamId: n.sanPhamId, sanPhamTen: n.sanPhamTen, ky: n.ky,
    tuNgay: n.tuNgay, denNgay: n.denNgay, apDung: n.apDung, userIds: n.userIds ?? [], dangChay: n.dangChay,
  }));
}

/** Đã trao nhiệm vụ nào cho ai ở kỳ nào: khoá "nv:user:ky". */
export async function daTraoNhiemVu(projectId: number, nvIds: number[]): Promise<Set<string>> {
  if (nvIds.length === 0) return new Set();
  const rows = await db
    .select({ nv: diemThuong.nhiemVuId, u: diemThuong.userId, k: diemThuong.kyKey })
    .from(diemThuong)
    .where(and(eq(diemThuong.projectId, projectId), inArray(diemThuong.nhiemVuId, nvIds)));
  return new Set(rows.map((r) => `${r.nv}:${r.u}:${r.k}`));
}

export async function tenNguoi(ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const r = await db.select({ id: users.id, ten: users.displayName }).from(users).where(inArray(users.id, ids));
  return new Map(r.map((x) => [x.id, x.ten]));
}
