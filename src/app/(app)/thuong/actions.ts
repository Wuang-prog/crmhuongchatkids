"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { diemThuong, nhanhProducts, nhiemVuThuong, projectMembers, type User } from "@/db/schema";
import { khoaCuaHang } from "@/lib/nhanh-cred";
import { requireUser } from "@/lib/auth";
import { apDungCho, docDiem, kyChuaNgay, mocKy, tienCuaDiem, tienDo, type ApDung, type ChiTieu, type KyNhiemVu } from "@/lib/thuong";
import { dsNguoiNhan, soLieuTheoTaiKhoan } from "@/lib/thuong-db";
import { guiThongBao } from "@/lib/thong-bao/gui";
import { formatMoney } from "@/lib/format";

type KetQua = { ok: true; thongBao?: string } | { ok: false; error: string };

/** Thưởng là tiền thật — CHỈ admin hệ thống ghi (QL xem được phân tích). */
async function kiemAdmin(): Promise<Pick<User, "id" | "role"> | { error: string }> {
  const user = await requireUser();
  if (user.role !== "admin") return { error: "Chỉ admin mới thưởng / đặt nhiệm vụ được." };
  return user;
}

const ngayHopLe = (s: unknown): s is string =>
  typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);

async function laThanhVien(projectId: number, userId: number): Promise<boolean> {
  const r = await db
    .select({ u: projectMembers.userId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .limit(1);
  return r.length > 0;
}

/** Báo cho người được thưởng (thông báo đẩy, nếu họ đã bật). Lỗi không làm hỏng việc thưởng. */
async function baoNguoiNhan(userId: number, diem: number, lyDo: string) {
  await guiThongBao(
    [
      {
        userId,
        noiDung: {
          tieuDe: `🎁 Bạn được thưởng ${diem.toLocaleString("vi-VN")} điểm`,
          noiDung: `${lyDo} (= ${formatMoney(tienCuaDiem(diem))})`,
          url: "/thuong",
          tag: `thuong-${Date.now()}`,
        },
      },
    ],
    null,
  ).catch((e) => console.error("[thuong] gửi thông báo lỗi", e));
}

export async function tangThuong(input: { projectId: number; userId: number; diem: string; lyDo: string }): Promise<KetQua> {
  const ad = await kiemAdmin();
  if ("error" in ad) return { ok: false, error: ad.error };
  const projectId = Number(input.projectId);
  const userId = Number(input.userId);
  if (!Number.isInteger(projectId) || !Number.isInteger(userId)) return { ok: false, error: "Chọn người được thưởng." };
  const diem = docDiem(input.diem);
  if (diem == null) return { ok: false, error: "Số điểm không hợp lệ (số nguyên dương, 100 điểm = 100.000₫)." };
  const lyDo = (input.lyDo ?? "").trim().slice(0, 300);
  if (lyDo.length < 3) return { ok: false, error: "Ghi lý do thưởng." };
  if (!(await laThanhVien(projectId, userId))) return { ok: false, error: "Người này không thuộc job." };

  await db.insert(diemThuong).values({ projectId, userId, diem, lyDo, createdBy: ad.id });
  await baoNguoiNhan(userId, diem, lyDo);
  revalidatePath("/thuong");
  return { ok: true };
}

export async function xoaThuong(input: { projectId: number; id: number }): Promise<KetQua> {
  const ad = await kiemAdmin();
  if ("error" in ad) return { ok: false, error: ad.error };
  await db
    .delete(diemThuong)
    .where(and(eq(diemThuong.id, Number(input.id)), eq(diemThuong.projectId, Number(input.projectId))));
  revalidatePath("/thuong");
  return { ok: true };
}

const CHI_TIEU: ChiTieu[] = ["doanh_thu", "so_don", "khach_lam", "san_pham", "tay"];
const KY: KyNhiemVu[] = ["ngay", "tuan", "thang", "khoang"];
const AP_DUNG: ApDung[] = ["tat_ca", "sale", "cham", "chon"];

export async function taoNhiemVu(input: {
  projectId: number;
  ten: string;
  moTa?: string;
  diem: string;
  chiTieu: string;
  mucTieu?: string;
  sanPhamId?: number | string;
  ky: string;
  tuNgay?: string;
  denNgay?: string;
  apDung: string;
  userIds?: number[];
}): Promise<KetQua> {
  const ad = await kiemAdmin();
  if ("error" in ad) return { ok: false, error: ad.error };
  const projectId = Number(input.projectId);
  if (!Number.isInteger(projectId)) return { ok: false, error: "Thiếu job." };
  const ten = (input.ten ?? "").trim().slice(0, 120);
  if (ten.length < 3) return { ok: false, error: "Đặt tên nhiệm vụ." };
  const diem = docDiem(input.diem);
  if (diem == null) return { ok: false, error: "Điểm thưởng không hợp lệ." };
  const chiTieu = input.chiTieu as ChiTieu;
  const ky = input.ky as KyNhiemVu;
  const apDung = input.apDung as ApDung;
  if (!CHI_TIEU.includes(chiTieu) || !KY.includes(ky) || !AP_DUNG.includes(apDung))
    return { ok: false, error: "Thiếu chỉ tiêu / kỳ / người áp dụng." };
  let mucTieu: number | null = null;
  if (chiTieu !== "tay") {
    mucTieu = docDiem(input.mucTieu ?? "");
    if (mucTieu == null) return { ok: false, error: "Nhập mức chỉ tiêu (số nguyên dương)." };
  }
  // Chỉ tiêu sản phẩm: mã phải có trong danh mục cửa hàng của ĐÚNG job (mã số trùng giữa
  // các cửa hàng — HCMAB 186 = Canxi Hàn, HC COS 186 = Chăn xanh).
  let sanPhamId: number | null = null;
  let sanPhamTen: string | null = null;
  if (chiTieu === "san_pham") {
    const id = Number(input.sanPhamId);
    const ch = await khoaCuaHang(projectId);
    if (!Number.isInteger(id) || id <= 0 || ch == null) return { ok: false, error: "Chọn sản phẩm." };
    const [p] = await db
      .select({ name: nhanhProducts.name })
      .from(nhanhProducts)
      .where(and(eq(nhanhProducts.businessId, ch), eq(nhanhProducts.nhanhId, id)))
      .limit(1);
    if (!p) return { ok: false, error: "Sản phẩm không có trong danh mục của job." };
    sanPhamId = id;
    sanPhamTen = p.name;
  }
  let tuNgay: string | null = null;
  let denNgay: string | null = null;
  if (ky === "khoang") {
    if (!ngayHopLe(input.tuNgay) || !ngayHopLe(input.denNgay) || input.tuNgay > input.denNgay)
      return { ok: false, error: "Chọn ngày bắt đầu / kết thúc của đợt." };
    tuNgay = input.tuNgay;
    denNgay = input.denNgay;
  }
  const userIds = apDung === "chon" ? [...new Set((input.userIds ?? []).map(Number).filter(Number.isInteger))] : [];
  if (apDung === "chon" && userIds.length === 0) return { ok: false, error: "Chọn ít nhất một người." };

  await db.insert(nhiemVuThuong).values({
    projectId, ten, moTa: (input.moTa ?? "").trim().slice(0, 300) || null, diem, chiTieu, mucTieu, sanPhamId, sanPhamTen, ky, tuNgay, denNgay,
    apDung, userIds, createdBy: ad.id,
  });
  revalidatePath("/thuong");
  return { ok: true };
}

export async function doiNhiemVu(input: { projectId: number; id: number; dangChay?: boolean; xoa?: boolean }): Promise<KetQua> {
  const ad = await kiemAdmin();
  if ("error" in ad) return { ok: false, error: ad.error };
  const where = and(eq(nhiemVuThuong.id, Number(input.id)), eq(nhiemVuThuong.projectId, Number(input.projectId)));
  // Xoá nhiệm vụ: điểm đã trao GIỮ NGUYÊN (khoá ngoại set null) — lịch sử tiền không mất.
  if (input.xoa) await db.delete(nhiemVuThuong).where(where);
  else await db.update(nhiemVuThuong).set({ dangChay: Boolean(input.dangChay) }).where(where);
  revalidatePath("/thuong");
  return { ok: true };
}

/** Trao thưởng nhiệm vụ cho một người ở kỳ chứa ngày `ngay`. Chỉ tiêu tự đo → máy chủ đo lại. */
export async function traoNhiemVu(input: { projectId: number; nhiemVuId: number; userId: number; ngay: string }): Promise<KetQua> {
  const ad = await kiemAdmin();
  if ("error" in ad) return { ok: false, error: ad.error };
  const projectId = Number(input.projectId);
  const userId = Number(input.userId);
  if (!ngayHopLe(input.ngay)) return { ok: false, error: "Ngày không hợp lệ." };
  const [nv] = await db
    .select()
    .from(nhiemVuThuong)
    .where(and(eq(nhiemVuThuong.id, Number(input.nhiemVuId)), eq(nhiemVuThuong.projectId, projectId)))
    .limit(1);
  if (!nv) return { ok: false, error: "Không thấy nhiệm vụ." };
  const ky = kyChuaNgay(nv, input.ngay);
  if (!ky) return { ok: false, error: "Ngày này nằm ngoài đợt của nhiệm vụ." };
  const nguoi = (await dsNguoiNhan(projectId)).find((u) => u.id === userId);
  if (!nguoi || !apDungCho({ apDung: nv.apDung, userIds: nv.userIds ?? [] }, nguoi))
    return { ok: false, error: "Nhiệm vụ không áp dụng cho người này." };
  if (nv.chiTieu !== "tay") {
    const { from, to } = mocKy(ky);
    const so =
      (await soLieuTheoTaiKhoan(projectId, from, to, ad, nv.sanPhamId ? [nv.sanPhamId] : [])).get(userId) ??
      { doanhThu: 0, soDon: 0, khachLam: 0, nhan: 0 };
    if (!tienDo(nv, so)?.dat) return { ok: false, error: "Người này chưa đạt chỉ tiêu trong kỳ." };
  }
  const lyDo = `Hoàn thành nhiệm vụ: ${nv.ten} (${ky.nhan})`;
  const r = await db
    .insert(diemThuong)
    .values({ projectId, userId, diem: nv.diem, lyDo, nhiemVuId: nv.id, kyKey: ky.key, createdBy: ad.id })
    .onConflictDoNothing({
      target: [diemThuong.nhiemVuId, diemThuong.userId, diemThuong.kyKey],
      where: sql`nhiem_vu_id is not null`,
    })
    .returning({ id: diemThuong.id });
  if (r.length === 0) return { ok: false, error: "Đã trao nhiệm vụ này cho người này trong kỳ rồi." };
  await baoNguoiNhan(userId, nv.diem, lyDo);
  revalidatePath("/thuong");
  return { ok: true, thongBao: `Đã trao ${nv.diem.toLocaleString("vi-VN")} điểm cho ${nguoi.ten}` };
}
