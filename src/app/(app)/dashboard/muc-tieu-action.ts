"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import { laThangHopLe } from "@/lib/muc-tieu";
import { datMucTieu } from "@/lib/muc-tieu-thang";

/** Trần mục tiêu — 100 tỷ/tháng; gõ thừa số 0 không lọt thành mục tiêu vô nghĩa. */
const MUC_TIEU_TOI_DA = 100_000_000_000;

/**
 * ĐẶT MỤC TIÊU DOANH THU THÁNG cho job (18/09/2026). Admin hệ thống hoặc QL/quản trị của
 * job. Ghi đè nếu đã có; giữ ai đặt + lúc đặt để dashboard hiện.
 */
export async function datMucTieuThang(input: {
  projectId: number;
  thang: string;
  doanhThu: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const projectId = Number(input.projectId);
  if (!Number.isInteger(projectId)) return { ok: false, error: "Thiếu job." };
  if (!laThangHopLe(input.thang)) return { ok: false, error: "Tháng không hợp lệ." };
  const doanhThu = Math.round(Number(input.doanhThu));
  if (!Number.isFinite(doanhThu) || doanhThu <= 0)
    return { ok: false, error: "Mục tiêu phải là số dương." };
  if (doanhThu > MUC_TIEU_TOI_DA)
    return { ok: false, error: "Mục tiêu quá lớn — kiểm tra lại số 0." };

  const vaiTro = await getProjectRole(user, projectId);
  if (vaiTro !== "admin" && vaiTro !== "ql" && vaiTro !== "project_admin")
    return { ok: false, error: "Chỉ quản lý job mới đặt được mục tiêu." };

  await datMucTieu({ projectId, thang: input.thang, doanhThu, userId: user.id });
  revalidatePath("/dashboard");
  return { ok: true };
}
