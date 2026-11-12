"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { cauHinhTaiChinh, chiPhi } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole, QUAN_LY_JOB, vaiTroDat } from "@/lib/scope";
import { docSoTien } from "@/lib/doc-so-tien";
import { MAX_MONEY_VND } from "@/lib/money";
import { canChonPage, laChiPhiPr, laLoaiChiPhi, LOAI_CHI_PHI, pageHopLe } from "@/lib/tai-chinh";
import { suaGiaVon } from "@/lib/quyen-tai-chinh";

type KetQua = { ok: true } | { ok: false; error: string };

async function kiemQuyen(
  projectId: number,
  choMarketing = false,
): Promise<{ userId: number; laMarketing: boolean; chiPr: boolean } | { error: string }> {
  const user = await requireUser();
  const vaiTro = await getProjectRole(user, projectId);
  // Tiền nhà, điện nước là số nhạy cảm của công ty — chỉ quản lý job (và admin).
  // 30/10/2026 — chủ: "QL và marketing chỉ thấy doanh thu và chi phí PR" → QL chỉ nhập / xoá chi phí PR;
  // vận hành + % giá vốn chỉ admin.
  if (vaiTroDat(vaiTro, QUAN_LY_JOB)) return { userId: user.id, laMarketing: false, chiPr: !suaGiaVon(user.role) };
  // 16/10/2026 — chủ: "tài khoản marketing có phần nhập chi ads". Marketing thành viên job
  // nhập được chi phí PR (ads/KOL) và xoá khoản CHÍNH MÌNH nhập; không đụng vận hành, % giá vốn.
  if (choMarketing && vaiTro === "marketing") return { userId: user.id, laMarketing: true, chiPr: true };
  return { error: "Chỉ quản lý job mới nhập được chi phí." };
}

function ngayHopLe(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00+07:00`);
  return !isNaN(d.getTime()) && d.getFullYear() >= 2024;
}

export async function themChiPhi(input: {
  projectId: number;
  ngay: string;
  loai: string;
  soTien: string;
  ghiChu?: string;
  nguonPage?: string;
}): Promise<KetQua> {
  const projectId = Number(input.projectId);
  if (!Number.isInteger(projectId)) return { ok: false, error: "Thiếu job." };
  const q = await kiemQuyen(projectId, true);
  if ("error" in q) return { ok: false, error: q.error };

  if (!ngayHopLe(input.ngay)) return { ok: false, error: "Ngày không hợp lệ." };
  if (!laLoaiChiPhi(input.loai)) return { ok: false, error: "Chọn loại chi phí." };
  if (q.chiPr && !laChiPhiPr(input.loai))
    return { ok: false, error: "Bạn chỉ nhập được chi phí quảng cáo / KOL (chi phí vận hành: admin)." };
  const nguonPage = (input.nguonPage ?? "").trim();
  if (!nguonPage && canChonPage(input.loai)) return { ok: false, error: "Chọn page Facebook (Hương Chất Kids / Mommy And Baby / Kids by HC)." };
  if (!pageHopLe(input.loai, nguonPage)) return { ok: false, error: input.loai === "ads_meta" ? "Quảng cáo Meta chọn page Hương Chất Kids, Mommy And Baby hoặc Kids by HC." : "Nguồn page không hợp lệ." };
  // Nhận cả "1,5tr", "900k", "2 tỷ" như ô mục tiêu tháng.
  const soTien = docSoTien(input.soTien ?? "");
  if (soTien == null || !Number.isInteger(soTien) || soTien <= 0)
    return { ok: false, error: "Số tiền không hợp lệ (vd 1500000, 1,5tr, 900k)." };
  // Trần 2 tỷ/lần nhập như mọi ô tiền khác — gõ thừa số 0 không lọt vào lợi nhuận.
  if (soTien > MAX_MONEY_VND)
    return { ok: false, error: "Số tiền quá lớn cho một lần nhập — kiểm tra lại số 0." };

  await db.insert(chiPhi).values({
    projectId,
    ngay: input.ngay,
    loai: input.loai,
    soTien,
    ghiChu: (input.ghiChu ?? "").trim().slice(0, 200) || null,
    nguonPage: nguonPage || null,
    nguoiNhap: q.userId,
  });
  revalidatePath("/chi-phi");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function xoaChiPhi(input: { projectId: number; id: number }): Promise<KetQua> {
  const projectId = Number(input.projectId);
  const q = await kiemQuyen(projectId, true);
  if ("error" in q) return { ok: false, error: q.error };
  const xoa = await db
    .delete(chiPhi)
    .where(
      and(
        eq(chiPhi.id, Number(input.id)),
        eq(chiPhi.projectId, projectId),
        // Marketing chỉ xoá khoản chính mình nhập; QL chỉ xoá khoản PR (30/10/2026).
        ...(q.laMarketing ? [eq(chiPhi.nguoiNhap, q.userId)] : []),
        ...(q.chiPr ? [inArray(chiPhi.loai, LOAI_CHI_PHI.filter((l) => l.nhom === "pr").map((l) => l.loai))] : []),
      ),
    )
    .returning({ id: chiPhi.id });
  if (!xoa.length) return { ok: false, error: q.laMarketing ? "Chỉ xoá được khoản chính bạn nhập." : "Không thấy khoản chi." };
  revalidatePath("/chi-phi");
  revalidatePath("/dashboard");
  return { ok: true };
}

/**
 * ĐỔI PAGE MỘT KHOẢN ĐÃ NHẬP (13/11/2026 — chủ tách "Kids - Mommy" thành Hương Chất Kids / Mommy And Baby; khoản cũ phải phân lại
 * tay). Cùng quyền với xoá: marketing chỉ khoản mình nhập, QL chỉ khoản PR. Không đổi số tiền / ngày / loại.
 */
export async function doiPageChiPhi(input: { projectId: number; id: number; nguonPage: string }): Promise<KetQua> {
  const projectId = Number(input.projectId);
  const q = await kiemQuyen(projectId, true);
  if ("error" in q) return { ok: false, error: q.error };
  const dong = await db.query.chiPhi.findFirst({ where: and(eq(chiPhi.id, Number(input.id)), eq(chiPhi.projectId, projectId)) });
  if (!dong) return { ok: false, error: "Không thấy khoản chi." };
  if (q.laMarketing && dong.nguoiNhap !== q.userId) return { ok: false, error: "Chỉ đổi được khoản chính bạn nhập." };
  if (q.chiPr && !laChiPhiPr(dong.loai)) return { ok: false, error: "Bạn chỉ sửa được chi phí quảng cáo / KOL." };
  const page = (input.nguonPage ?? "").trim();
  if (!page && canChonPage(dong.loai)) return { ok: false, error: "Quảng cáo Meta phải có page." };
  if (!pageHopLe(dong.loai, page)) return { ok: false, error: "Page không hợp lệ cho loại chi phí này." };
  await db.update(chiPhi).set({ nguonPage: page || null }).where(eq(chiPhi.id, dong.id));
  revalidatePath("/chi-phi");
  return { ok: true };
}

/** % giá vốn trên doanh thu (0–99,99). Rỗng = xoá (lợi nhuận hiện cảnh báo chưa trừ). */
export async function luuGiaVon(input: {
  projectId: number;
  phanTram: string;
}): Promise<KetQua> {
  const projectId = Number(input.projectId);
  const q = await kiemQuyen(projectId);
  if ("error" in q) return { ok: false, error: q.error };
  if (q.chiPr) return { ok: false, error: "Chỉ admin được khai % giá vốn." };
  const raw = (input.phanTram ?? "").trim().replace(",", ".").replace(/%$/, "");
  let giaTri: string | null = null;
  if (raw) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n >= 100)
      return { ok: false, error: "% giá vốn phải từ 0 đến dưới 100." };
    giaTri = n.toFixed(2);
  }
  await db
    .insert(cauHinhTaiChinh)
    .values({ projectId, giaVonPhanTram: giaTri, updatedBy: q.userId, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: cauHinhTaiChinh.projectId,
      set: { giaVonPhanTram: giaTri, updatedBy: q.userId, updatedAt: new Date() },
    });
  revalidatePath("/chi-phi");
  revalidatePath("/dashboard");
  return { ok: true };
}
