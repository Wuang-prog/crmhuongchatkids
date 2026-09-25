"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { cauHinhTaiChinh, chiPhi } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole, QUAN_LY_JOB, vaiTroDat } from "@/lib/scope";
import { docSoTien } from "@/lib/doc-so-tien";
import { MAX_MONEY_VND } from "@/lib/money";
import { laLoaiChiPhi } from "@/lib/tai-chinh";

type KetQua = { ok: true } | { ok: false; error: string };

async function kiemQuyen(projectId: number): Promise<{ userId: number } | { error: string }> {
  const user = await requireUser();
  const vaiTro = await getProjectRole(user, projectId);
  // Tiền nhà, điện nước là số nhạy cảm của công ty — chỉ quản lý job (và admin).
  if (!vaiTroDat(vaiTro, QUAN_LY_JOB)) return { error: "Chỉ quản lý job mới nhập được chi phí." };
  return { userId: user.id };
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
}): Promise<KetQua> {
  const projectId = Number(input.projectId);
  if (!Number.isInteger(projectId)) return { ok: false, error: "Thiếu job." };
  const q = await kiemQuyen(projectId);
  if ("error" in q) return { ok: false, error: q.error };

  if (!ngayHopLe(input.ngay)) return { ok: false, error: "Ngày không hợp lệ." };
  if (!laLoaiChiPhi(input.loai)) return { ok: false, error: "Chọn loại chi phí." };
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
    nguoiNhap: q.userId,
  });
  revalidatePath("/chi-phi");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function xoaChiPhi(input: { projectId: number; id: number }): Promise<KetQua> {
  const projectId = Number(input.projectId);
  const q = await kiemQuyen(projectId);
  if ("error" in q) return { ok: false, error: q.error };
  await db
    .delete(chiPhi)
    .where(and(eq(chiPhi.id, Number(input.id)), eq(chiPhi.projectId, projectId)));
  revalidatePath("/chi-phi");
  revalidatePath("/dashboard");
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
