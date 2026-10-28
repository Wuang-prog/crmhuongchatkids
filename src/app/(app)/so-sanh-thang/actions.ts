"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, mucTieuCaNhan, nhanSuBanHang } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import { homNayVn } from "@/lib/ky-loc";
import { laThangHopLe } from "@/lib/muc-tieu";
import { datMucTieu } from "@/lib/muc-tieu-thang";
import { HE_SO, type Muc } from "@/lib/ke-hoach-thang-thuan";
import type { DuLieuKeHoach } from "@/lib/ke-hoach-thang";

const TRAN = 100_000_000_000;
const so = (v: unknown, tran = TRAN) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= tran ? n : 0;
};
const soHoacNull = (v: unknown) => (v == null ? null : so(v));
const chuoi = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");

/**
 * ÁP DỤNG KẾ HOẠCH THÁNG (28/10/2026). Admin hệ thống / QL / quản trị job: ghi mục tiêu doanh thu job
 * (muc_tieu_thang — Dashboard) + lưu kế hoạch (ke_hoach_thang). Mục tiêu TỪNG NGƯỜI (muc_tieu_ca_nhan — Sale &
 * CSKH, Thưởng) CHỈ admin ghi, đúng luật cũ của công cụ chia team. Số do trình duyệt gửi được kẹp lại ở đây.
 */
export async function apDungKeHoach(input: {
  projectId: number;
  thang: string;
  muc: Muc;
  duLieu: DuLieuKeHoach;
}): Promise<{ ok: true; daGhiNguoi: number } | { ok: false; loi: string }> {
  const u = await requireUser();
  const projectId = Number(input.projectId);
  const vaiTro = await getProjectRole(u, projectId);
  if (vaiTro !== "admin" && vaiTro !== "ql" && vaiTro !== "project_admin") return { ok: false, loi: "Chỉ quản lý job mới đặt được kế hoạch." };
  if (!laThangHopLe(input.thang) || input.thang < homNayVn().slice(0, 7)) return { ok: false, loi: "Chỉ đặt cho tháng này hoặc tháng tới." };
  const muc: Muc = input.muc in HE_SO ? input.muc : "phan_dau";
  const d = input.duLieu ?? ({} as DuLieuKeHoach);
  const doanhThuCrm = so(d.doanhThuCrm);
  if (doanhThuCrm <= 0) return { ok: false, loi: "Mục tiêu doanh thu phải lớn hơn 0." };

  // Chỉ nhận nhân viên thuộc job này.
  const ids = (Array.isArray(d.nguoi) ? d.nguoi : []).map((x) => Number(x?.nhanSuId)).filter(Number.isInteger);
  const hopLe = ids.length
    ? new Set((await db.select({ id: nhanSuBanHang.id }).from(nhanSuBanHang).where(and(eq(nhanSuBanHang.projectId, projectId), inArray(nhanSuBanHang.id, ids)))).map((x) => x.id))
    : new Set<number>();
  const nguoi = (Array.isArray(d.nguoi) ? d.nguoi : [])
    .filter((x) => hopLe.has(Number(x?.nhanSuId)))
    .map((x) => ({ nhanSuId: Number(x.nhanSuId), ten: chuoi(x.ten, 120), mucTieu: so(x.mucTieu) }));

  const sach: DuLieuKeHoach = {
    doanhThuCrm,
    doanhThuSan: so(d.doanhThuSan),
    tong: doanhThuCrm + so(d.doanhThuSan),
    soDon: soHoacNull(d.soDon),
    giaTriTb: soHoacNull(d.giaTriTb),
    donKhachCu: soHoacNull(d.donKhachCu),
    donKhachMoi: soHoacNull(d.donKhachMoi),
    khachTiemNangCan: soHoacNull(d.khachTiemNangCan),
    nganSachQc: soHoacNull(d.nganSachQc),
    tuan: (Array.isArray(d.tuan) ? d.tuan : []).slice(0, 6).map((t) => ({ nhan: chuoi(t.nhan, 20), tuNgay: so(t.tuNgay, 31), denNgay: so(t.denNgay, 31), mucTieu: so(t.mucTieu) })),
    nguon: (Array.isArray(d.nguon) ? d.nguon : []).slice(0, 40).map((x) => ({ nguon: chuoi(x.nguon, 80), mucTieu: so(x.mucTieu) })),
    nguoi,
    sp: (Array.isArray(d.sp) ? d.sp : []).slice(0, 20).map((x) => ({ ten: chuoi(x.ten, 200), slMucTieu: so(x.slMucTieu, 1e7), canNhap: so(x.canNhap, 1e7) })),
    kpi: {
      tyLeHuyToiDa: Math.min(100, Math.max(0, Number(d.kpi?.tyLeHuyToiDa) || 0)),
      tyLeChamToiThieu: Math.min(100, Math.max(0, Number(d.kpi?.tyLeChamToiThieu) || 0)),
      tyLeQuayLaiToiThieu: Math.min(100, Math.max(0, Number(d.kpi?.tyLeQuayLaiToiThieu) || 0)),
      giaTriTbToiThieu: soHoacNull(d.kpi?.giaTriTbToiThieu),
    },
    ghiChu: chuoi(d.ghiChu, 500) || undefined,
  };

  await datMucTieu({ projectId, thang: input.thang, doanhThu: doanhThuCrm, userId: u.id });
  let daGhiNguoi = 0;
  if (u.role === "admin") {
    for (const x of nguoi) {
      if (x.mucTieu <= 0) continue;
      await db
        .insert(mucTieuCaNhan)
        .values({ projectId, nhanSuId: x.nhanSuId, thang: input.thang, doanhThu: x.mucTieu, updatedBy: u.id })
        .onConflictDoUpdate({ target: [mucTieuCaNhan.nhanSuId, mucTieuCaNhan.thang], set: { doanhThu: x.mucTieu, updatedBy: u.id, updatedAt: new Date() } });
      daGhiNguoi++;
    }
  }
  await db.execute(sql`
    insert into ke_hoach_thang (project_id, thang, muc, du_lieu, updated_by, updated_at)
    values (${projectId}, ${input.thang}, ${muc}, ${JSON.stringify(sach)}::jsonb, ${u.id}, now())
    on conflict (project_id, thang) do update set muc = excluded.muc, du_lieu = excluded.du_lieu, updated_by = excluded.updated_by, updated_at = now()`);
  await db.insert(adminAudit).values({
    actorUserId: u.id,
    action: "ap_dung_ke_hoach_thang",
    targetType: "project",
    targetId: projectId,
    detail: { thang: input.thang, muc, doanhThuCrm, doanhThuSan: sach.doanhThuSan, soNguoi: daGhiNguoi },
  });
  revalidatePath("/so-sanh-thang");
  revalidatePath("/dashboard");
  revalidatePath("/doanh-thu-team");
  return { ok: true, daGhiNguoi };
}
