import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { diemThuong, nhiemVuThuong, users, type User } from "@/db/schema";
import { docNhanSuBanHang, soLieuBanHang } from "@/lib/so-lieu-ban-hang";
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
): Promise<Map<number, SoLieuDayDu>> {
  const [ds, so, hd] = await Promise.all([
    docNhanSuBanHang(projectId),
    soLieuBanHang(projectId, from, to, user),
    tongHoatDong(projectId, from, to),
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
    id: n.id, ten: n.ten, moTa: n.moTa, diem: n.diem, chiTieu: n.chiTieu, mucTieu: n.mucTieu, ky: n.ky,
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
