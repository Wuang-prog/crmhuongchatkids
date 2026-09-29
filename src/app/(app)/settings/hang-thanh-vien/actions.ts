"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { chuanHoaDsHang, HANG_TV_MAC_DINH } from "@/lib/hang-thanh-vien";
import { luuDsHangTv } from "@/lib/hang-thanh-vien-db";

type KetQua = { ok: true } | { ok: false; loi: string };

/** Lưu danh sách hạng thành viên (chỉ admin). `datLai` = quay về mặc định chủ chốt 30/09. */
export async function luuHangThanhVien(vao: unknown, datLai = false): Promise<KetQua> {
  const user = await requireUser();
  if (user.role !== "admin") return { ok: false, loi: "Chỉ admin được chỉnh hạng thành viên." };
  const c = chuanHoaDsHang(datLai ? HANG_TV_MAC_DINH : vao);
  if (!c.ok) return { ok: false, loi: c.loi };
  await luuDsHangTv(c.ds, user.id);
  // Nhãn hạng nằm ở mọi trang (layout nạp) — làm mới toàn bộ.
  revalidatePath("/", "layout");
  return { ok: true };
}
