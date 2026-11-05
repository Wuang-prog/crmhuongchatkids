"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, nhanhProducts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { vnDateString } from "@/lib/format";
import { getProjectsForUser } from "@/lib/scope";
import { cuaHangCuaJob } from "@/lib/kho";
import { layMocKho } from "@/lib/kho-crm";
import { chotPhieuChuaRo, dayPhieuSangNhanh, ghiTonDau, suaGiaPhieu, taoPhieuNhap, xoaPhieuNhap, xoaTonDau } from "@/lib/kho-nhap-dau";
import { loiNgayKho } from "@/lib/kho-nhap-dau-thuan";

// TỒN ĐẦU + PHIẾU NHẬP (05/11/2026, lib/kho-nhap-dau.ts). Nhập: admin / QL / kho. Xoá: admin. Số tiền: chỉ admin (cùng
// luật "giá vốn chỉ admin thấy" ở tab Kho), người khác chỉ ghi số lượng. Mọi thao tác ghi admin_audit.

type KetQua = { ok: true; tinNhan?: string } | { ok: false; loi: string };

const SL_TOI_DA = 1_000_000;
const TIEN_TOI_DA = 100_000_000_000;

async function quyen(projectId: number, vaiTro = ["admin", "ql", "kho"]) {
  const u = await requireUser();
  if (!vaiTro.includes(u.role)) return null;
  if (!(await getProjectsForUser(u)).some((p) => p.id === Number(projectId))) return null;
  const ch = await cuaHangCuaJob(Number(projectId));
  if (!ch) return null;
  const moc = await layMocKho(ch.khoa);
  return moc ? { u, ch, moc } : null;
}

const mocNgay = (mocLuc: string) => vnDateString(new Date(mocLuc));

async function maHopLe(khoa: string, ids: number[]): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const r = await db
    .select({ id: nhanhProducts.nhanhId })
    .from(nhanhProducts)
    .where(and(eq(nhanhProducts.businessId, khoa), inArray(nhanhProducts.nhanhId, ids)));
  return new Set(r.map((x) => x.id));
}

export async function luuTonDau(input: { projectId: number; nhanhId: number; ngay: string; sl: number; giaTri: number; ghiChu: string }): Promise<KetQua> {
  const q = await quyen(input.projectId);
  if (!q) return { ok: false, loi: "Bạn không có quyền, hoặc cửa hàng chưa có mốc tồn kho." };
  const loiNgay = loiNgayKho(String(input.ngay), mocNgay(q.moc.mocLuc), vnDateString());
  if (loiNgay) return { ok: false, loi: loiNgay };
  const sl = Number(input.sl);
  if (!Number.isInteger(sl) || sl < 0 || sl > SL_TOI_DA) return { ok: false, loi: "Số lượng tồn phải là số nguyên từ 0 trở lên." };
  const pid = Number(input.nhanhId);
  if (!(await maHopLe(q.ch.khoa, [pid])).has(pid)) return { ok: false, loi: "Sản phẩm không thuộc cửa hàng này." };
  const laAdmin = q.u.role === "admin";
  const tien = Number(input.giaTri);
  if (laAdmin && (!Number.isFinite(tien) || tien < 0 || tien > TIEN_TOI_DA)) return { ok: false, loi: "Giá trị tồn không hợp lệ." };
  const ghiChu = String(input.ghiChu ?? "").trim().slice(0, 300);
  await ghiTonDau(q.ch.khoa, [{ pid, ngay: input.ngay, sl, giaTri: laAdmin ? Math.round(tien) : null, ghiChu }], q.u.id);
  await db.insert(adminAudit).values({
    actorUserId: q.u.id,
    action: "ghi_ton_dau",
    targetType: "project",
    targetId: Number(input.projectId),
    detail: { cuaHang: q.ch.khoa || "chung", nhanhId: pid, ngay: input.ngay, sl },
  });
  revalidatePath("/kho");
  return { ok: true };
}

export async function boTonDau(projectId: number, nhanhId: number): Promise<KetQua> {
  const q = await quyen(projectId, ["admin"]);
  if (!q) return { ok: false, loi: "Chỉ admin được xoá tồn đầu." };
  const pid = Number(nhanhId);
  if (!(await xoaTonDau(q.ch.khoa, pid))) return { ok: false, loi: "Không tìm thấy dòng tồn đầu." };
  await db.insert(adminAudit).values({ actorUserId: q.u.id, action: "xoa_ton_dau", targetType: "project", targetId: Number(projectId), detail: { cuaHang: q.ch.khoa || "chung", nhanhId: pid } });
  revalidatePath("/kho");
  return { ok: true };
}

export async function lapPhieuNhap(input: {
  projectId: number;
  ngay: string;
  ncc: string;
  nguoiGiao: string;
  nvMua: string;
  dienGiai: string;
  dong: { nhanhId: number; sl: number; donGia: number; tyLeCk: number }[];
}): Promise<KetQua> {
  const q = await quyen(input.projectId);
  if (!q) return { ok: false, loi: "Bạn không có quyền, hoặc cửa hàng chưa có mốc tồn kho." };
  const homNay = vnDateString();
  const loiNgay = loiNgayKho(String(input.ngay), mocNgay(q.moc.mocLuc), homNay);
  if (loiNgay) return { ok: false, loi: loiNgay };
  const raw = Array.isArray(input.dong) ? input.dong.slice(0, 200) : [];
  if (!raw.length) return { ok: false, loi: "Phiếu chưa có dòng hàng nào." };
  const laAdmin = q.u.role === "admin";
  const dong = [];
  for (const d of raw) {
    const sl = Number(d.sl);
    const donGia = laAdmin ? Number(d.donGia) : 0;
    const tyLeCk = laAdmin ? Number(d.tyLeCk) : 0;
    if (!Number.isInteger(sl) || sl <= 0 || sl > SL_TOI_DA) return { ok: false, loi: "Số lượng mỗi dòng phải là số nguyên lớn hơn 0." };
    if (!Number.isFinite(donGia) || donGia < 0 || donGia > TIEN_TOI_DA) return { ok: false, loi: "Đơn giá không hợp lệ." };
    if (!Number.isFinite(tyLeCk) || tyLeCk < 0 || tyLeCk > 100) return { ok: false, loi: "Tỷ lệ chiết khấu phải từ 0 đến 100%." };
    dong.push({ pid: Number(d.nhanhId), sl, donGia, tyLeCk });
  }
  const hop = await maHopLe(q.ch.khoa, dong.map((d) => d.pid));
  if (dong.some((d) => !hop.has(d.pid))) return { ok: false, loi: "Có sản phẩm không thuộc cửa hàng này." };
  const chu = (v: unknown) => String(v ?? "").trim().slice(0, 200);
  const kq = await taoPhieuNhap({
    khoa: q.ch.khoa,
    mocLuc: q.moc.mocLuc,
    homNay,
    ngay: input.ngay,
    ncc: chu(input.ncc),
    nguoiGiao: chu(input.nguoiGiao),
    nvMua: chu(input.nvMua),
    dienGiai: chu(input.dienGiai),
    dong,
    userId: q.u.id,
  });
  await db.insert(adminAudit).values({
    actorUserId: q.u.id,
    action: "lap_phieu_nhap",
    targetType: "project",
    targetId: Number(input.projectId),
    detail: { cuaHang: q.ch.khoa || "chung", soPhieu: kq.soPhieu, ngay: input.ngay, soDong: dong.length },
  });
  revalidatePath("/kho");
  return { ok: true, tinNhan: `Đã lập phiếu ${kq.soPhieu}` };
}

export async function boPhieuNhap(projectId: number, id: number): Promise<KetQua> {
  const q = await quyen(projectId, ["admin"]);
  if (!q) return { ok: false, loi: "Chỉ admin được xoá phiếu nhập." };
  const so = await xoaPhieuNhap(q.ch.khoa, Number(id));
  if (!so) return { ok: false, loi: "Không tìm thấy phiếu." };
  await db.insert(adminAudit).values({ actorUserId: q.u.id, action: "xoa_phieu_nhap", targetType: "project", targetId: Number(projectId), detail: { cuaHang: q.ch.khoa || "chung", soPhieu: so } });
  revalidatePath("/kho");
  return { ok: true };
}

export async function nhapGiaPhieu(projectId: number, id: number, dong: { id: number; donGia: number; tyLeCk: number }[]): Promise<KetQua> {
  const q = await quyen(projectId, ["admin"]);
  if (!q) return { ok: false, loi: "Chỉ admin được nhập giá phiếu." };
  const ds = (Array.isArray(dong) ? dong : []).slice(0, 200).map((d) => ({ id: Number(d.id), donGia: Number(d.donGia), tyLeCk: Number(d.tyLeCk) || 0 }));
  if (!ds.length) return { ok: false, loi: "Phiếu không có dòng hàng." };
  if (ds.some((d) => !Number.isFinite(d.donGia) || d.donGia < 0 || d.donGia > TIEN_TOI_DA || d.tyLeCk < 0 || d.tyLeCk > 100)) return { ok: false, loi: "Đơn giá hoặc chiết khấu không hợp lệ." };
  const loi = await suaGiaPhieu(q.ch.khoa, Number(id), ds);
  if (loi) return { ok: false, loi };
  await db.insert(adminAudit).values({ actorUserId: q.u.id, action: "sua_gia_phieu_nhap", targetType: "project", targetId: Number(projectId), detail: { cuaHang: q.ch.khoa || "chung", phieuId: Number(id), soDong: ds.length } });
  revalidatePath("/kho");
  return { ok: true };
}

/** Admin bấm từng phiếu: đẩy rồi không xoá được qua API, nên không tự đẩy khi lưu. */
export async function dayPhieuNhanh(projectId: number, id: number): Promise<KetQua> {
  const q = await quyen(projectId, ["admin"]);
  if (!q) return { ok: false, loi: "Chỉ admin được đẩy phiếu sang Nhanh." };
  const kq = await dayPhieuSangNhanh(q.ch, Number(id), q.u.id);
  await db.insert(adminAudit).values({
    actorUserId: q.u.id,
    action: "day_phieu_nhanh",
    targetType: "project",
    targetId: Number(projectId),
    detail: { cuaHang: q.ch.khoa || "chung", phieuId: Number(id), ...(kq.ok ? { billId: kq.billId } : { loi: kq.loi }) },
  });
  revalidatePath("/kho");
  return kq.ok ? { ok: true, tinNhan: `Đã tạo phiếu #${kq.billId} trên Nhanh` } : { ok: false, loi: kq.loi };
}

export async function chotChuaRo(projectId: number, id: number, daCo: boolean): Promise<KetQua> {
  const q = await quyen(projectId, ["admin"]);
  if (!q) return { ok: false, loi: "Chỉ admin được xử lý." };
  if (!(await chotPhieuChuaRo(q.ch.khoa, Number(id), Boolean(daCo), null))) return { ok: false, loi: "Phiếu không ở trạng thái chờ kiểm tra." };
  await db.insert(adminAudit).values({ actorUserId: q.u.id, action: "chot_phieu_chua_ro", targetType: "project", targetId: Number(projectId), detail: { cuaHang: q.ch.khoa || "chung", phieuId: Number(id), daCo: Boolean(daCo) } });
  revalidatePath("/kho");
  return { ok: true };
}
